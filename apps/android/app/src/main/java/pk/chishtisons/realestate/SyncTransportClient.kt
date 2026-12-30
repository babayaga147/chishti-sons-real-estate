package pk.chishtisons.realestate

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URL
import java.security.MessageDigest
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

/**
 * Pinned HTTPS transport for the Windows desktop sync service.
 *
 * The peer certificate is accepted only when its SHA-256 fingerprint matches
 * the value explicitly confirmed during pairing. Hostnames are intentionally
 * not accepted: V1 sync is limited to a private LAN IP address.
 */
object SyncTransportClient {
    private const val MAX_REQUEST_BYTES = 1_048_576
    private const val MAX_RESPONSE_BYTES = 1_048_576
    private const val CONNECT_TIMEOUT_MS = 8_000
    private const val READ_TIMEOUT_MS = 15_000

    fun post(
        host: String,
        port: Int,
        certificateSha256: String,
        bearerToken: String?,
        path: String,
        body: JSONObject
    ): JSONObject {
        require(port in 1..65535) { "Invalid sync service port." }
        require(path.matches(Regex("/v1/[a-zA-Z0-9/_-]{1,100}"))) { "Invalid sync endpoint." }
        if (bearerToken != null) require(bearerToken.length in 32..512) { "Invalid paired-device credential." }
        val address = parsePrivateAddress(host)
        val expectedPin = normalizeFingerprint(certificateSha256)
        val payload = body.toString().toByteArray(Charsets.UTF_8)
        require(payload.size in 1..MAX_REQUEST_BYTES) { "Sync request exceeds the allowed size." }

        val trustManager = object : X509TrustManager {
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()

            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {
                throw java.security.cert.CertificateException("Client certificates are not accepted.")
            }

            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
                if (chain.isEmpty()) throw java.security.cert.CertificateException("Missing server certificate.")
                chain[0].checkValidity()
                val actual = MessageDigest.getInstance("SHA-256").digest(chain[0].encoded)
                val expected = expectedPin.hexToBytes()
                if (!MessageDigest.isEqual(actual, expected)) {
                    throw java.security.cert.CertificateException("The Windows sync certificate fingerprint changed. Pair again.")
                }
            }
        }
        val ssl = SSLContext.getInstance("TLS").apply {
            init(null, arrayOf(trustManager), java.security.SecureRandom())
        }

        val url = URL("https://${address.hostAddress}:$port$path")
        val connection = (url.openConnection() as HttpsURLConnection).apply {
            sslSocketFactory = ssl.socketFactory
            // The certificate is authenticated by its exact out-of-band pin above.
            hostnameVerifier = javax.net.ssl.HostnameVerifier { _, _ -> true }
            requestMethod = "POST"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            if (bearerToken != null) setRequestProperty("Authorization", "Bearer $bearerToken")
            setFixedLengthStreamingMode(payload.size)
        }

        try {
            connection.outputStream.use { it.write(payload) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val response = stream?.use { input ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    if (output.size() + count > MAX_RESPONSE_BYTES) {
                        throw IllegalStateException("Sync response exceeds the allowed size.")
                    }
                    output.write(buffer, 0, count)
                }
                output.toByteArray().toString(Charsets.UTF_8)
            }.orEmpty()
            if (status !in 200..299) {
                val detail = runCatching { JSONObject(response).optString("error") }.getOrNull()
                throw IllegalStateException(detail?.takeIf { it.isNotBlank() }
                    ?: "Sync service rejected the request ($status).")
            }
            return JSONObject(response).also { result ->
                require(result.optInt("protocolVersion") == 1) { "Unsupported sync protocol version." }
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun parsePrivateAddress(host: String): InetAddress {
        require(host.length in 7..45 && host.matches(Regex("[0-9a-fA-F:.]+"))) {
            "Enter the Windows device's private Wi-Fi IP address."
        }
        val address = InetAddress.getByName(host)
        require(address is Inet4Address) { "Enter the Windows device IPv4 address shown in Wi-Fi settings." }
        require(address.isSiteLocalAddress || address.isLinkLocalAddress) {
            "Sync is restricted to a private local network."
        }
        require(!address.isMulticastAddress && !address.isAnyLocalAddress) { "Invalid local sync address." }
        return address
    }

    private fun normalizeFingerprint(value: String): String {
        val normalized = value.replace(":", "").replace(" ", "").lowercase()
        require(normalized.matches(Regex("[0-9a-f]{64}"))) { "Invalid certificate fingerprint." }
        return normalized
    }

    private fun String.hexToBytes(): ByteArray =
        chunked(2).map { it.toInt(16).toByte() }.toByteArray()
}
