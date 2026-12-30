package pk.chishtisons.realestate

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Stores paired-device credentials encrypted with an AES-256 key held by Android Keystore.
 * The raw bearer token is never written to preferences or external storage.
 */
class SyncCredentialStore(context: Context) {
    private val preferences = context.applicationContext.getSharedPreferences(
        "chishti_sync_credentials", Context.MODE_PRIVATE
    )

    data class Pairing(
        val host: String,
        val port: Int,
        val certificateSha256: String,
        val bearerToken: String,
        val desktopDeviceId: String,
        val desktopName: String,
        val pairingRequestId: String
    )

    fun save(pairing: Pairing) {
        require(pairing.host.isNotBlank() && pairing.port in 1..65535)
        require(pairing.bearerToken.length in 32..512)
        require(pairing.certificateSha256.replace(":", "").matches(Regex("(?i)[0-9a-f]{64}")))
        val json = JSONObject().apply {
            put("host", pairing.host)
            put("port", pairing.port)
            put("certificateSha256", pairing.certificateSha256)
            put("bearerToken", pairing.bearerToken)
            put("desktopDeviceId", pairing.desktopDeviceId)
            put("desktopName", pairing.desktopName)
            put("pairingRequestId", pairing.pairingRequestId)
        }.toString()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val encrypted = cipher.doFinal(json.toByteArray(Charsets.UTF_8))
        val encoded = Base64.encodeToString(encrypted, Base64.NO_WRAP)
        val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
        check(preferences.edit().putString("credential", encoded).putString("iv", iv).commit()) {
            "Could not securely save the paired-device credentials."
        }
    }

    fun load(): Pairing? {
        val encoded = preferences.getString("credential", null) ?: return null
        val iv = preferences.getString("iv", null) ?: return null
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(),
                GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
            val plain = cipher.doFinal(Base64.decode(encoded, Base64.NO_WRAP))
            val json = JSONObject(plain.toString(Charsets.UTF_8))
            Pairing(
                host = json.getString("host"),
                port = json.getInt("port"),
                certificateSha256 = json.getString("certificateSha256"),
                bearerToken = json.getString("bearerToken"),
                desktopDeviceId = json.getString("desktopDeviceId"),
                desktopName = json.getString("desktopName"),
                pairingRequestId = json.optString("pairingRequestId")
            )
        } catch (_: Exception) {
            clear()
            null
        }
    }

    fun clear() {
        preferences.edit().clear().commit()
        runCatching {
            KeyStore.getInstance("AndroidKeyStore").apply { load(null); deleteEntry(KEY_ALIAS) }
        }
    }

    private fun getOrCreateKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build())
        return generator.generateKey()
    }

    companion object {
        private const val KEY_ALIAS = "chishti-v3-sync-key"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
    }
}
