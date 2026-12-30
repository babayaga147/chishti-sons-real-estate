package pk.chishtisons.realestate

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class SyncRunResult(
    val sent: Int,
    val received: Int,
    val applied: Int,
    val conflicts: Int,
    val duplicates: Int
)

/**
 * Executes one bounded, resumable bidirectional sync round.
 * Call from Dispatchers.IO. Every received change is committed locally before
 * its ID is acknowledged to the Windows peer.
 */
object SyncEngine {
    private const val PAGE_SIZE = 200

    fun syncOnce(database: AppDatabase, pairing: SyncCredentialStore.Pairing): SyncRunResult {
        val peerId = pairing.desktopDeviceId
        require(peerId.isNotBlank() && peerId != database.getSyncDeviceId()) {
            "The paired Windows device identity is invalid."
        }

        var applied = 0
        var conflicts = 0
        var duplicates = 0
        val allOutgoing = database.exportPendingSyncChangesForPeer(peerId, PAGE_SIZE)
        val outgoing = JSONArray()
        for (index in 0 until allOutgoing.length()) {
            val candidate = JSONArray(outgoing.toString()).put(allOutgoing.getJSONObject(index))
            if (candidate.toString().toByteArray(Charsets.UTF_8).size > 900_000) break
            outgoing.put(allOutgoing.getJSONObject(index))
        }
        if (allOutgoing.length() > 0 && outgoing.length() == 0) {
            throw IllegalStateException("A single pending record is too large for the V1 sync limit.")
        }
        val sentIds = (0 until outgoing.length()).map { outgoing.getJSONObject(it).getString("changeId") }
        var sent = 0
        if (outgoing.length() > 0) {
            val push = JSONObject().apply {
                put("protocolVersion", 1)
                put("requestId", UUID.randomUUID().toString())
                put("senderDeviceId", database.getSyncDeviceId())
                put("changes", outgoing)
            }
            val result = SyncTransportClient.post(
                pairing.host, pairing.port, pairing.certificateSha256, pairing.bearerToken,
                "/v1/sync/push", push
            )
            val accepted = result.optJSONArray("acceptedChangeIds")
                ?: throw IllegalStateException("Windows sync service returned no push acknowledgements.")
            val acceptedIds = (0 until accepted.length()).map { accepted.getString(it) }.distinct()
            val outcomes = result.optJSONArray("outcomes") ?: JSONArray()
            for (index in 0 until outcomes.length()) {
                when (outcomes.getJSONObject(index).optString("result")) {
                    "applied" -> applied++
                    "conflict" -> conflicts++
                    "duplicate" -> duplicates++
                }
            }
            require(acceptedIds.all { it in sentIds }) { "Windows acknowledged a change that this phone did not send." }
            if (acceptedIds.isNotEmpty()) database.acknowledgeSyncChangesForPeer(peerId, acceptedIds)
            sent = acceptedIds.size
        }

        val pull = JSONObject().apply {
            put("protocolVersion", 1)
            put("requestId", UUID.randomUUID().toString())
            put("senderDeviceId", database.getSyncDeviceId())
            put("limit", PAGE_SIZE)
        }
        val pulled = SyncTransportClient.post(
            pairing.host, pairing.port, pairing.certificateSha256, pairing.bearerToken,
            "/v1/sync/pull", pull
        ).optJSONArray("changes") ?: JSONArray()

        require(pulled.length() <= PAGE_SIZE) { "Windows returned an oversized sync page." }
        val receivedIds = mutableListOf<String>()
        for (index in 0 until pulled.length()) {
            val change = pulled.getJSONObject(index)
            val changeId = change.getString("changeId")
            when (database.applyIncomingRecordChange(change)) {
                "applied" -> applied++
                "conflict" -> conflicts++
                "duplicate" -> duplicates++
                else -> throw IllegalStateException("The phone could not classify an incoming change.")
            }
            receivedIds.add(changeId)
        }

        if (receivedIds.isNotEmpty()) {
            val ack = JSONObject().apply {
                put("protocolVersion", 1)
                put("requestId", UUID.randomUUID().toString())
                put("senderDeviceId", database.getSyncDeviceId())
                put("changeIds", JSONArray(receivedIds.distinct()))
            }
            val result = SyncTransportClient.post(
                pairing.host, pairing.port, pairing.certificateSha256, pairing.bearerToken,
                "/v1/sync/ack", ack
            )
            require(result.optInt("acknowledged", -1) == receivedIds.distinct().size) {
                "Windows did not confirm durable receipt of all changes."
            }
        }
        return SyncRunResult(sent, receivedIds.size, applied, conflicts, duplicates)
    }
}
