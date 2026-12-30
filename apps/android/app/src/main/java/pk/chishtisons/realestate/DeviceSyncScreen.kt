package pk.chishtisons.realestate

import android.os.Build
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.UUID

@Composable
fun DeviceSyncScreen(database: AppDatabase, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val credentialStore = remember { SyncCredentialStore(context) }
    val scroll = rememberScrollState()
    val scope = rememberCoroutineScope()
    var pairing by remember { mutableStateOf(credentialStore.load()) }
    var host by remember { mutableStateOf("") }
    var port by remember { mutableStateOf("47831") }
    var fingerprint by remember { mutableStateOf("") }
    var pairingCode by remember { mutableStateOf("") }
    var pendingApproval by remember { mutableStateOf<SyncCredentialStore.Pairing?>(null) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var pendingNetworkAction by remember { mutableStateOf<(() -> Unit)?>(null) }
    val localNetworkPermission = "android.permission.ACCESS_LOCAL_NETWORK"
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val action = pendingNetworkAction
        pendingNetworkAction = null
        if (granted) action?.invoke() else error = "Allow Local network access in Android permissions to sync with your PC."
    }
    fun withLocalNetworkPermission(action: () -> Unit) {
        if (Build.VERSION.SDK_INT >= 37 && context.checkSelfPermission(localNetworkPermission) != PackageManager.PERMISSION_GRANTED) {
            pendingNetworkAction = action
            permissionLauncher.launch(localNetworkPermission)
        } else action()
    }

    Column(modifier.fillMaxSize().verticalScroll(scroll).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("DEVICE SYNCHRONISATION", color = Color(0xFF168C83), fontWeight = FontWeight.Bold)
        Text("Windows ↔ Android over your private Wi-Fi", style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold)
        Text("No cloud account is used. Pairing is protected by a one-time code, your approval on Windows, and a pinned HTTPS certificate.")
        Text("V1 transfers contacts, properties, deals, finance ledger entries and meetings. Commission details, individual payment history and media files remain local for now.", style = MaterialTheme.typography.bodySmall, color = Color(0xFF718096))

        if (pairing == null) {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Connect to your Windows PC", fontWeight = FontWeight.Bold)
                    OutlinedTextField(host, { host = it.trim() }, label = { Text("Windows private Wi-Fi IPv4") },
                        modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(port, { port = it.filter(Char::isDigit).take(5) },
                        label = { Text("Port") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(pairingCode, { pairingCode = it.filter(Char::isDigit).take(8) },
                        label = { Text("One-time pairing code") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                    OutlinedTextField(fingerprint, { fingerprint = it.trim() },
                        label = { Text("Certificate SHA-256 fingerprint") },
                        modifier = Modifier.fillMaxWidth(), minLines = 2)
                    Button(onClick = { withLocalNetworkPermission {
                        scope.launch {
                            busy = true; error = ""; message = ""
                            try {
                                val selectedPort = port.toInt()
                                val deviceId = database.getSyncDeviceId()
                                val request = withContext(Dispatchers.IO) {
                                    SyncTransportClient.post(host, selectedPort, fingerprint, null,
                                        "/v1/pair/request", JSONObject().apply {
                                            put("protocolVersion", 1)
                                            put("pairingCode", pairingCode)
                                            put("deviceId", deviceId)
                                            put("deviceName", Build.MODEL.ifBlank { "Android device" })
                                            put("platform", "android")
                                        })
                                }
                                val requestId = request.getString("requestId")
                                var outcome: JSONObject? = null
                                for (attempt in 0 until 60) {
                                    delay(2000)
                                    val status = withContext(Dispatchers.IO) {
                                        SyncTransportClient.post(host, selectedPort, fingerprint, null,
                                            "/v1/pair/status", JSONObject().apply {
                                                put("protocolVersion", 1)
                                                put("requestId", requestId)
                                            })
                                    }
                                    if (status.optString("status") != "pending") {
                                        outcome = status
                                        break
                                    }
                                }
                                val finalStatus = outcome
                                if (finalStatus == null) throw IllegalStateException("Pairing timed out. Start a new invitation on Windows.")
                                when (finalStatus.optString("status")) {
                                    "approved" -> pendingApproval = SyncCredentialStore.Pairing(
                                        host, selectedPort, fingerprint, finalStatus.getString("bearerToken"),
                                        finalStatus.getString("desktopDeviceId"), finalStatus.optString("desktopName", "Windows PC"), requestId
                                    )
                                    "rejected" -> throw IllegalStateException("The Windows user rejected this pairing request.")
                                    else -> throw IllegalStateException("Pairing did not complete. Try a new invitation.")
                                }
                            } catch (exception: Exception) {
                                error = exception.message ?: "Could not pair with the Windows PC."
                            } finally { busy = false }
                        }
                    } }, enabled = !busy && host.isNotBlank() && pairingCode.length == 8 && fingerprint.isNotBlank(),
                        modifier = Modifier.fillMaxWidth()) {
                        if (busy) CircularProgressIndicator() else Text("Request pairing")
                    }
                    Text("The PC owner must approve the phone on Windows. The phone will then ask you to approve the PC here.",
                        style = MaterialTheme.typography.bodySmall, color = Color(0xFF718096))
                }
            }
        } else {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Paired Windows device", fontWeight = FontWeight.Bold)
                    Text(pairing!!.desktopName, style = MaterialTheme.typography.titleMedium)
                    Text("${pairing!!.host}:${pairing!!.port}")
                    Text("Certificate pin verified for each HTTPS request.", color = Color(0xFF168C83))
                    Button(onClick = { withLocalNetworkPermission {
                        scope.launch {
                            busy = true; error = ""; message = ""
                            try {
                                val result = withContext(Dispatchers.IO) { SyncEngine.syncOnce(database, pairing!!) }
                                message = "Sync complete. Sent ${result.sent}; received ${result.received}; applied ${result.applied}; conflicts ${result.conflicts}; duplicates ${result.duplicates}."
                            } catch (exception: Exception) {
                                error = exception.message ?: "Sync could not be completed."
                            } finally { busy = false }
                        }
                    } }, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                        if (busy) CircularProgressIndicator() else Text("Sync now")
                    }
                    TextButton(onClick = { withLocalNetworkPermission {
                        scope.launch {
                            busy = true; error = ""
                            try {
                                withContext(Dispatchers.IO) {
                                    SyncTransportClient.post(pairing!!.host, pairing!!.port,
                                        pairing!!.certificateSha256, pairing!!.bearerToken,
                                        "/v1/pair/revoke", JSONObject().apply {
                                            put("protocolVersion", 1)
                                            put("requestId", UUID.randomUUID().toString())
                                            put("senderDeviceId", database.getSyncDeviceId())
                                        })
                                    database.revokeTrustedSyncPeer(pairing!!.desktopDeviceId)
                                    credentialStore.clear()
                                }
                                pairing = null
                                message = "Pairing was revoked on both devices."
                            } catch (exception: Exception) {
                                error = exception.message ?: "Could not revoke pairing. Keep the saved connection until the PC is reachable."
                            } finally { busy = false }
                        }
                    } }, enabled = !busy) { Text("Revoke pairing") }
                }
            }
        }

        pendingApproval?.let { candidate ->
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFEAF4F2))) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Approve Windows device?", fontWeight = FontWeight.Bold)
                    Text("${candidate.desktopName} (${candidate.host})")
                    Text("The certificate fingerprint matched the value entered above. Approving saves its access token in Android Keystore-encrypted storage.")
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            scope.launch {
                                busy = true
                                try {
                                    withContext(Dispatchers.IO) {
                                        database.registerTrustedSyncPeer(candidate.desktopDeviceId, candidate.desktopName, "windows")
                                        credentialStore.save(candidate)
                                        runCatching {
                                            SyncTransportClient.post(candidate.host, candidate.port,
                                                candidate.certificateSha256, candidate.bearerToken,
                                                "/v1/pair/complete", JSONObject().apply {
                                                    put("protocolVersion", 1)
                                                    put("requestId", UUID.randomUUID().toString())
                                                    put("senderDeviceId", database.getSyncDeviceId())
                                                    put("pairRequestId", candidate.pairingRequestId)
                                                })
                                        }
                                    }
                                    pairing = credentialStore.load()
                                    pendingApproval = null
                                    message = "Pairing saved. You can now sync over this Wi-Fi network."
                                } catch (exception: Exception) {
                                    error = exception.message ?: "Could not save pairing."
                                } finally { busy = false }
                            }
                        }, enabled = !busy) { Text("Approve and save") }
                        TextButton(onClick = {
                            withLocalNetworkPermission {
                                scope.launch {
                                    busy = true
                                    try {
                                        withContext(Dispatchers.IO) {
                                            SyncTransportClient.post(candidate.host, candidate.port,
                                                candidate.certificateSha256, candidate.bearerToken,
                                                "/v1/pair/revoke", JSONObject().apply {
                                                    put("protocolVersion", 1)
                                                    put("requestId", UUID.randomUUID().toString())
                                                    put("senderDeviceId", database.getSyncDeviceId())
                                                })
                                        }
                                        pendingApproval = null
                                        message = "Pairing request declined and the Windows access token revoked."
                                    } catch (exception: Exception) {
                                        error = exception.message ?: "Could not decline pairing securely."
                                    } finally { busy = false }
                                }
                            }
                        }, enabled = !busy) { Text("Decline") }
                    }
                }
            }
        }

        if (busy && pairing == null && pendingApproval == null) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                CircularProgressIndicator()
                Text("Waiting for Windows approval…")
            }
        }
        if (message.isNotBlank()) Text(message, color = Color(0xFF168C83))
        if (error.isNotBlank()) Text(error, color = MaterialTheme.colorScheme.error)
        Spacer(Modifier.height(12.dp))
    }
}
