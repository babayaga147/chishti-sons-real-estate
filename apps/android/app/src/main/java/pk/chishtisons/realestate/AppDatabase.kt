package pk.chishtisons.realestate

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONObject
import org.json.JSONArray
import java.time.Instant
import java.util.UUID

data class AppRecord(
    val id: String,
    val type: String,
    val data: JSONObject,
    val updatedAt: String
)

class AppDatabase(context: Context) : SQLiteOpenHelper(context, "chishti-sons-mobile.sqlite", null, 4) {
    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""CREATE TABLE records (
            id TEXT PRIMARY KEY NOT NULL, record_type TEXT NOT NULL, legacy_id TEXT,
            data_json TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
        )""".trimIndent())
        db.execSQL("""CREATE TABLE sync_changes (
            change_id TEXT PRIMARY KEY NOT NULL, record_id TEXT NOT NULL, operation TEXT NOT NULL,
            revision INTEGER NOT NULL, payload_json TEXT NOT NULL, created_at TEXT NOT NULL,
            source_device_id TEXT NOT NULL, entity_type TEXT NOT NULL, base_revision INTEGER NOT NULL,
            journal_version INTEGER NOT NULL DEFAULT 2, acknowledged_at TEXT
        )""".trimIndent())
        db.execSQL("""CREATE TABLE sync_devices (
            device_id TEXT PRIMARY KEY NOT NULL, device_name TEXT NOT NULL, platform TEXT NOT NULL,
            trusted INTEGER NOT NULL DEFAULT 0, first_seen_at TEXT NOT NULL, last_seen_at TEXT NOT NULL
        )""".trimIndent())
        db.execSQL("""CREATE TABLE sync_conflicts (
            conflict_id TEXT PRIMARY KEY NOT NULL, entity_type TEXT NOT NULL, record_id TEXT NOT NULL,
            local_payload_json TEXT NOT NULL, remote_payload_json TEXT NOT NULL, detected_at TEXT NOT NULL,
            resolved_at TEXT, resolution TEXT
        )""".trimIndent())
        db.execSQL("CREATE TABLE app_metadata (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)")
        db.execSQL("CREATE INDEX idx_records_type_updated ON records(record_type, updated_at)")
        db.execSQL("CREATE INDEX idx_sync_changes_pending ON sync_changes(acknowledged_at, created_at)")
        db.execSQL("INSERT INTO app_metadata(key,value) VALUES('schema_version','3')")
        db.execSQL("INSERT INTO app_metadata(key,value) VALUES('device_id','${UUID.randomUUID()}')")
        createExtendedSyncTables(db)
        createPeerAckTables(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Additive-only. Existing records and journal entries are preserved.
        if (oldVersion < 2) {
            db.execSQL("UPDATE app_metadata SET value='2' WHERE key='schema_version'")
        }
        if (oldVersion < 3) {
            createExtendedSyncTables(db)
            db.execSQL("UPDATE app_metadata SET value='3' WHERE key='schema_version'")
        }
        if (oldVersion < 4) {
            createPeerAckTables(db)
            db.execSQL("UPDATE app_metadata SET value='4' WHERE key='schema_version'")
        }
    }

    private fun createPeerAckTables(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS sync_peer_ack (change_id TEXT NOT NULL, peer_device_id TEXT NOT NULL, acknowledged_at TEXT NOT NULL, PRIMARY KEY(change_id,peer_device_id))")
        db.execSQL("CREATE TABLE IF NOT EXISTS sync_peer_state (peer_device_id TEXT PRIMARY KEY NOT NULL, last_sync_at TEXT, last_error TEXT)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_sync_peer_ack_peer ON sync_peer_ack(peer_device_id,acknowledged_at)")
    }

    private fun createExtendedSyncTables(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS deal_commissions (id TEXT PRIMARY KEY NOT NULL, deal_id TEXT NOT NULL UNIQUE, data_json TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT)")
        db.execSQL("CREATE TABLE IF NOT EXISTS finance_payments (id TEXT PRIMARY KEY NOT NULL, ledger_entry_id TEXT NOT NULL, amount TEXT NOT NULL, payment_date TEXT NOT NULL, payment_method TEXT NOT NULL, reference TEXT NOT NULL, notes TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT)")
        db.execSQL("CREATE TABLE IF NOT EXISTS media_assets (id TEXT PRIMARY KEY NOT NULL, file_name TEXT NOT NULL, stored_name TEXT NOT NULL, local_path TEXT NOT NULL, mime_type TEXT NOT NULL, file_size INTEGER NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, property_id TEXT, client_id TEXT, deal_id TEXT, created_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, deleted_at TEXT)")
        db.execSQL("CREATE TABLE IF NOT EXISTS sync_applied_changes (change_id TEXT PRIMARY KEY NOT NULL, source_device_id TEXT NOT NULL, entity_type TEXT NOT NULL, record_id TEXT NOT NULL, applied_at TEXT NOT NULL)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_mobile_commissions_deal ON deal_commissions(deal_id)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_mobile_payments_entry ON finance_payments(ledger_entry_id, payment_date, created_at)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_mobile_media_created ON media_assets(created_at)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_sync_applied_record ON sync_applied_changes(entity_type, record_id)")
    }

    // V2 sync exchange primitives. These methods do not open a network listener.
    fun getSyncDeviceId(): String = readableDatabase.rawQuery(
        "SELECT value FROM app_metadata WHERE key='device_id'", null
    ).use { c -> if (c.moveToFirst()) c.getString(0) else throw IllegalStateException("Device identity is missing.") }

    fun exportPendingSyncChanges(limit: Int = 200): JSONArray {
        require(limit in 1..1000) { "Invalid sync batch size." }
        val result = JSONArray()
        readableDatabase.rawQuery(
            "SELECT change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version FROM sync_changes WHERE acknowledged_at IS NULL ORDER BY created_at,change_id LIMIT ?",
            arrayOf(limit.toString())
        ).use { c ->
            while (c.moveToNext()) {
                result.put(JSONObject().apply {
                    put("changeId", c.getString(0)); put("recordId", c.getString(1))
                    put("operation", c.getString(2)); put("revision", c.getInt(3))
                    put("payload", JSONObject(c.getString(4))); put("createdAt", c.getString(5))
                    put("sourceDeviceId", c.getString(6)); put("entityType", c.getString(7))
                    put("baseRevision", c.getInt(8)); put("journalVersion", c.getInt(9))
                })
            }
        }
        return result
    }

    fun acknowledgeSyncChanges(changeIds: List<String>) {
        if (changeIds.isEmpty()) return
        require(changeIds.size <= 1000 && changeIds.all { it.isNotBlank() })
        val db = writableDatabase
        val now = Instant.now().toString()
        db.beginTransaction()
        try {
            changeIds.distinct().forEach { id ->
                db.execSQL("UPDATE sync_changes SET acknowledged_at=? WHERE change_id=?", arrayOf(now, id))
            }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    // Incoming ordinary records are applied idempotently. A revision mismatch is
    // recorded as a conflict; local data is never silently overwritten.
    fun applyIncomingRecordChange(change: JSONObject): String {
        val changeId = change.optString("changeId")
        val sourceId = change.optString("sourceDeviceId")
        val entity = change.optString("entityType")
        val recordId = change.optString("recordId")
        val operation = change.optString("operation")
        val revision = change.optInt("revision", -1)
        val baseRevision = change.optInt("baseRevision", -1)
        val payload = change.optJSONObject("payload") ?: throw IllegalArgumentException("Missing change payload.")
        require(changeId.isNotBlank() && sourceId.isNotBlank() && sourceId != getSyncDeviceId())
        require(entity in listOf("contact","property","deal","ledger_entry","meeting"))
        require(recordId.isNotBlank() && operation in listOf("upsert","delete") && revision > 0 && baseRevision >= 0)
        require(change.optInt("journalVersion") == 2)
        require(payload.optString("id") == recordId && payload.optString("recordType") == entity)
        require(payload.optJSONObject("data") != null) { "Record data is required, including for tombstones." }
        val trusted = readableDatabase.rawQuery("SELECT trusted FROM sync_devices WHERE device_id=?", arrayOf(sourceId)).use { c -> c.moveToFirst() && c.getInt(0) == 1 }
        require(trusted) { "The sending device is not paired with this installation." }
        val db = writableDatabase
        val now = Instant.now().toString()
        db.beginTransaction()
        try {
            val already = db.rawQuery("SELECT 1 FROM sync_applied_changes WHERE change_id=?", arrayOf(changeId)).use { it.moveToFirst() }
            if (already) { db.setTransactionSuccessful(); return "duplicate" }
            val local = db.rawQuery("SELECT revision,data_json,record_type,created_at,updated_at,deleted_at FROM records WHERE id=?", arrayOf(recordId)).use { c ->
                if (c.moveToFirst()) JSONObject().apply {
                    put("revision", c.getInt(0)); put("data", JSONObject(c.getString(1)))
                    put("type", c.getString(2)); put("createdAt", c.getString(3))
                    put("updatedAt", c.getString(4)); put("deletedAt", c.getString(5))
                } else null
            }
            val localRevision = local?.optInt("revision") ?: 0
            if (localRevision != baseRevision) {
                val conflict = ContentValues().apply {
                    put("conflict_id", UUID.randomUUID().toString()); put("entity_type", entity)
                    put("record_id", recordId); put("local_payload_json", local?.toString() ?: "{}")
                    put("remote_payload_json", change.toString()); put("detected_at", now)
                }
                db.insertOrThrow("sync_conflicts", null, conflict)
                db.insertOrThrow("sync_applied_changes", null, ContentValues().apply {
                    put("change_id", changeId); put("source_device_id", sourceId)
                    put("entity_type", entity); put("record_id", recordId); put("applied_at", now)
                })
                db.setTransactionSuccessful()
                return "conflict"
            }
            val data = payload.getJSONObject("data")
            val createdAt = payload.optString("createdAt", now)
            val updatedAt = payload.optString("updatedAt", now)
            val deletedAt = if (operation == "delete") payload.optString("deletedAt", now) else null
            val values = ContentValues().apply {
                put("id", recordId); put("record_type", entity); put("data_json", data.toString())
                put("revision", revision); put("created_at", createdAt); put("updated_at", updatedAt)
                if (deletedAt == null) putNull("deleted_at") else put("deleted_at", deletedAt)
            }
            db.insertWithOnConflict("records", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            db.insertOrThrow("sync_applied_changes", null, ContentValues().apply {
                put("change_id", changeId); put("source_device_id", sourceId)
                put("entity_type", entity); put("record_id", recordId); put("applied_at", now)
            })
            db.setTransactionSuccessful()
            return "applied"
        } finally { db.endTransaction() }
    }

    fun activeRecordCount(type: String): Int = readableDatabase.rawQuery(
        "SELECT COUNT(*) FROM records WHERE record_type=? AND deleted_at IS NULL", arrayOf(type)
    ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

    fun totalActiveCount(): Int = readableDatabase.rawQuery(
        "SELECT COUNT(*) FROM records WHERE deleted_at IS NULL", null
    ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

    fun listRecords(type: String): List<AppRecord> {
        val result = mutableListOf<AppRecord>()
        readableDatabase.rawQuery(
            "SELECT id,data_json,updated_at FROM records WHERE record_type=? AND deleted_at IS NULL ORDER BY updated_at DESC",
            arrayOf(type)
        ).use { c ->
            while (c.moveToNext()) result.add(AppRecord(c.getString(0), type, JSONObject(c.getString(1)), c.getString(2)))
        }
        return result
    }

    fun saveRecord(type: String, id: String?, data: JSONObject): String {
        val db = writableDatabase
        val now = Instant.now().toString()
        val recordId = id?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString()
        val old = db.rawQuery("SELECT revision,created_at FROM records WHERE id=?", arrayOf(recordId))
            .use { c -> if (c.moveToFirst()) Pair(c.getInt(0), c.getString(1)) else null }
        val revision = (old?.first ?: 0) + 1
        val createdAt = old?.second ?: now
        val payload = JSONObject().apply {
            put("id", recordId); put("recordType", type); put("data", data)
            put("createdAt", createdAt); put("updatedAt", now); put("deletedAt", JSONObject.NULL)
        }
        db.beginTransaction()
        try {
            val values = ContentValues().apply {
                put("id", recordId); put("record_type", type); put("data_json", data.toString())
                put("revision", revision); put("created_at", createdAt); put("updated_at", now)
                putNull("deleted_at")
            }
            db.insertWithOnConflict("records", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            addJournal(db, recordId, type, "upsert", revision, if (old == null) 0 else revision - 1, payload, now)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
        return recordId
    }

    fun archiveRecord(record: AppRecord) {
        val db = writableDatabase
        val now = Instant.now().toString()
        db.beginTransaction()
        try {
            val revision = db.rawQuery("SELECT revision FROM records WHERE id=? AND deleted_at IS NULL",
                arrayOf(record.id)).use { c -> if (c.moveToFirst()) c.getInt(0) + 1 else 0 }
            if (revision > 0) {
                db.execSQL("UPDATE records SET revision=?,updated_at=?,deleted_at=? WHERE id=?",
                    arrayOf<Any?>(revision, now, now, record.id))
                val payload = JSONObject().apply {
                    put("id", record.id); put("recordType", record.type); put("data", record.data)
                    put("updatedAt", now); put("deletedAt", now)
                }
                addJournal(db, record.id, record.type, "delete", revision, revision - 1, payload, now)
            }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }


    // Sidecar entities use the same entity names and payload keys as Windows V2.
    // Device-local media paths are stored locally and are never placed in sync payloads.
    fun saveCommission(dealId: String, data: JSONObject, id: String? = null): String {
        require(dealId.isNotBlank()) { "A deal is required for commission terms." }
        val db = writableDatabase
        val now = Instant.now().toString()
        val existing = db.rawQuery(
            "SELECT id,revision,created_at FROM deal_commissions WHERE deal_id=? AND deleted_at IS NULL",
            arrayOf(dealId)
        ).use { c -> if (c.moveToFirst()) Triple(c.getString(0), c.getInt(1), c.getString(2)) else null }
        val recordId = id?.takeIf { it.isNotBlank() } ?: existing?.first ?: UUID.randomUUID().toString()
        val old = db.rawQuery("SELECT revision,created_at FROM deal_commissions WHERE id=?", arrayOf(recordId))
            .use { c -> if (c.moveToFirst()) Pair(c.getInt(0), c.getString(1)) else null }
        val revision = (old?.first ?: 0) + 1
        val createdAt = old?.second ?: existing?.third ?: now
        val payload = JSONObject().apply {
            put("id", recordId); put("dealId", dealId); put("data", data)
            put("createdAt", createdAt); put("updatedAt", now)
        }
        db.beginTransaction()
        try {
            val values = ContentValues().apply {
                put("id", recordId); put("deal_id", dealId); put("data_json", data.toString())
                put("revision", revision); put("created_at", createdAt); put("updated_at", now)
                putNull("deleted_at")
            }
            db.insertWithOnConflict("deal_commissions", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            addJournal(db, recordId, "commission", "upsert", revision, old?.first ?: 0, payload, now)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
        return recordId
    }

    fun listCommissions(): List<JSONObject> {
        val result = mutableListOf<JSONObject>()
        readableDatabase.rawQuery(
            "SELECT id,deal_id,data_json,created_at,updated_at,revision FROM deal_commissions WHERE deleted_at IS NULL ORDER BY updated_at DESC",
            null
        ).use { c ->
            while (c.moveToNext()) result.add(JSONObject().apply {
                put("id", c.getString(0)); put("dealId", c.getString(1))
                put("data", JSONObject(c.getString(2))); put("createdAt", c.getString(3))
                put("updatedAt", c.getString(4)); put("revision", c.getInt(5))
            })
        }
        return result
    }

    fun archiveCommission(id: String) {
        val db = writableDatabase
        val now = Instant.now().toString()
        val row = db.rawQuery(
            "SELECT deal_id,data_json,revision FROM deal_commissions WHERE id=? AND deleted_at IS NULL",
            arrayOf(id)
        ).use { c -> if (c.moveToFirst()) Triple(c.getString(0), c.getString(1), c.getInt(2)) else null }
            ?: return
        val revision = row.third + 1
        val payload = JSONObject().apply {
            put("id", id); put("dealId", row.first); put("data", JSONObject(row.second)); put("deletedAt", now)
        }
        db.beginTransaction()
        try {
            db.execSQL("UPDATE deal_commissions SET revision=?,updated_at=?,deleted_at=? WHERE id=?",
                arrayOf<Any?>(revision, now, now, id))
            addJournal(db, id, "commission", "delete", revision, revision - 1, payload, now)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    fun saveFinancePayment(
        entryId: String, amount: String, paymentDate: String, paymentMethod: String,
        reference: String = "", notes: String = "", id: String? = null
    ): String {
        require(entryId.isNotBlank()) { "A finance entry is required." }
        require(amount.matches(Regex("^\\d+(?:\\.\\d{1,2})?$")) && amount.toBigDecimalOrNull() != null &&
            amount.toBigDecimal() > java.math.BigDecimal.ZERO) { "Enter a valid payment amount." }
        require(paymentDate.matches(Regex("^\\d{4}-\\d{2}-\\d{2}$"))) { "Enter a valid payment date." }
        require(paymentMethod in listOf("Cash", "Bank transfer", "Cheque", "Online", "Other")) { "Choose a valid payment method." }
        val db = writableDatabase
        val now = Instant.now().toString()
        val paymentId = id?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString()
        db.beginTransaction()
        try {
            val entryRow = db.rawQuery(
                "SELECT data_json,revision FROM records WHERE id=? AND record_type='ledger_entry' AND deleted_at IS NULL",
                arrayOf(entryId)
            ).use { c -> if (c.moveToFirst()) Pair(JSONObject(c.getString(0)), c.getInt(1)) else null }
                ?: throw IllegalArgumentException("This finance entry could not be found.")
            val current = db.rawQuery(
                "SELECT COALESCE(SUM(CAST(amount AS REAL)),0) FROM finance_payments WHERE ledger_entry_id=? AND deleted_at IS NULL",
                arrayOf(entryId)
            ).use { c -> if (c.moveToFirst()) c.getDouble(0) else 0.0 }
            val total = entryRow.first.optString("amount").toBigDecimalOrNull()
                ?: throw IllegalArgumentException("The finance entry has an invalid total.")
            val remaining = total.subtract(java.math.BigDecimal.valueOf(current))
            require(amount.toBigDecimal() <= remaining) { "This payment is greater than the remaining balance." }
            val payload = JSONObject().apply {
                put("id", paymentId); put("entryId", entryId); put("amount", amount)
                put("paymentDate", paymentDate); put("paymentMethod", paymentMethod)
                put("reference", reference); put("notes", notes); put("createdAt", now)
            }
            val values = ContentValues().apply {
                put("id", paymentId); put("ledger_entry_id", entryId); put("amount", amount)
                put("payment_date", paymentDate); put("payment_method", paymentMethod)
                put("reference", reference); put("notes", notes); put("created_at", now)
                putNull("deleted_at")
            }
            db.insertOrThrow("finance_payments", null, values)
            addJournal(db, paymentId, "finance_payment", "upsert", 1, 0, payload, now)
            refreshFinancePaidTotals(db, entryId, now, entryRow.second)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
        return paymentId
    }

    fun listFinancePayments(entryId: String): List<JSONObject> {
        val result = mutableListOf<JSONObject>()
        readableDatabase.rawQuery(
            "SELECT id,amount,payment_date,payment_method,reference,notes,created_at FROM finance_payments WHERE ledger_entry_id=? AND deleted_at IS NULL ORDER BY payment_date DESC,created_at DESC",
            arrayOf(entryId)
        ).use { c ->
            while (c.moveToNext()) result.add(JSONObject().apply {
                put("id", c.getString(0)); put("entryId", entryId); put("amount", c.getString(1))
                put("paymentDate", c.getString(2)); put("paymentMethod", c.getString(3))
                put("reference", c.getString(4)); put("notes", c.getString(5)); put("createdAt", c.getString(6))
            })
        }
        return result
    }

    fun archiveFinancePayment(id: String) {
        val db = writableDatabase
        val now = Instant.now().toString()
        val entryId = db.rawQuery(
            "SELECT ledger_entry_id FROM finance_payments WHERE id=? AND deleted_at IS NULL", arrayOf(id)
        ).use { c -> if (c.moveToFirst()) c.getString(0) else null } ?: return
        db.beginTransaction()
        try {
            db.execSQL("UPDATE finance_payments SET deleted_at=? WHERE id=?", arrayOf(now, id))
            val payload = JSONObject().apply { put("id", id); put("entryId", entryId); put("deletedAt", now) }
            addJournal(db, id, "finance_payment", "delete", 1, 1, payload, now)
            val entryRevision = db.rawQuery("SELECT revision FROM records WHERE id=? AND record_type='ledger_entry' AND deleted_at IS NULL", arrayOf(entryId))
                .use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
            if (entryRevision > 0) refreshFinancePaidTotals(db, entryId, now, entryRevision)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    private fun refreshFinancePaidTotals(db: SQLiteDatabase, entryId: String, now: String, currentRevision: Int) {
        val row = db.rawQuery(
            "SELECT data_json FROM records WHERE id=? AND record_type='ledger_entry' AND deleted_at IS NULL",
            arrayOf(entryId)
        ).use { c -> if (c.moveToFirst()) JSONObject(c.getString(0)) else null } ?: return
        val paid = db.rawQuery(
            "SELECT COALESCE(SUM(CAST(amount AS REAL)),0) FROM finance_payments WHERE ledger_entry_id=? AND deleted_at IS NULL",
            arrayOf(entryId)
        ).use { c -> if (c.moveToFirst()) c.getDouble(0) else 0.0 }
        val total = row.optString("amount").toDoubleOrNull() ?: 0.0
        row.put("paidAmount", java.math.BigDecimal.valueOf(paid).setScale(2, java.math.RoundingMode.HALF_UP).stripTrailingZeros().toPlainString())
        row.put("paymentStatus", when {
            paid <= 0.000001 -> "Unpaid"
            paid >= total - 0.000001 -> "Paid"
            else -> "Partial"
        })
        val nextRevision = currentRevision + 1
        db.execSQL("UPDATE records SET data_json=?,revision=?,updated_at=? WHERE id=?",
            arrayOf<Any>(row.toString(), nextRevision, now, entryId))
        val payload = JSONObject().apply {
            put("id", entryId); put("recordType", "ledger_entry"); put("data", row)
            put("updatedAt", now); put("deletedAt", JSONObject.NULL)
        }
        addJournal(db, entryId, "ledger_entry", "upsert", nextRevision, currentRevision, payload, now)
    }

    fun saveMediaAsset(
        fileName: String, storedName: String, localPath: String, mimeType: String,
        fileSize: Long, category: String, description: String = "",
        propertyId: String? = null, clientId: String? = null, dealId: String? = null,
        id: String? = null
    ): String {
        require(fileName.isNotBlank() && storedName.isNotBlank() && localPath.isNotBlank()) {
            "File name, stored name and local file path are required."
        }
        require(fileSize >= 0L) { "File size cannot be negative." }
        val db = writableDatabase
        val now = Instant.now().toString()
        val assetId = id?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString()
        val old = db.rawQuery("SELECT revision,created_at FROM media_assets WHERE id=?", arrayOf(assetId))
            .use { c -> if (c.moveToFirst()) Pair(c.getInt(0), c.getString(1)) else null }
        val revision = (old?.first ?: 0) + 1
        val createdAt = old?.second ?: now
        val payload = JSONObject().apply {
            put("id", assetId); put("fileName", fileName); put("storedName", storedName)
            put("mimeType", mimeType); put("fileSize", fileSize); put("category", category)
            put("description", description); put("propertyId", propertyId ?: JSONObject.NULL)
            put("clientId", clientId ?: JSONObject.NULL); put("dealId", dealId ?: JSONObject.NULL)
            put("createdAt", createdAt); put("deletedAt", JSONObject.NULL)
        }
        db.beginTransaction()
        try {
            val values = ContentValues().apply {
                put("id", assetId); put("file_name", fileName); put("stored_name", storedName)
                put("local_path", localPath); put("mime_type", mimeType); put("file_size", fileSize)
                put("category", category); put("description", description)
                if (propertyId == null) putNull("property_id") else put("property_id", propertyId)
                if (clientId == null) putNull("client_id") else put("client_id", clientId)
                if (dealId == null) putNull("deal_id") else put("deal_id", dealId)
                put("created_at", createdAt); put("revision", revision); putNull("deleted_at")
            }
            db.insertWithOnConflict("media_assets", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            addJournal(db, assetId, "media_asset", "upsert", revision, old?.first ?: 0, payload, now)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
        return assetId
    }

    fun listMediaAssets(): List<JSONObject> {
        val result = mutableListOf<JSONObject>()
        readableDatabase.rawQuery(
            "SELECT id,file_name,stored_name,local_path,mime_type,file_size,category,description,property_id,client_id,deal_id,created_at,revision FROM media_assets WHERE deleted_at IS NULL ORDER BY created_at DESC",
            null
        ).use { c ->
            while (c.moveToNext()) result.add(JSONObject().apply {
                put("id", c.getString(0)); put("fileName", c.getString(1)); put("storedName", c.getString(2))
                put("localPath", c.getString(3)); put("mimeType", c.getString(4)); put("fileSize", c.getLong(5))
                put("category", c.getString(6)); put("description", c.getString(7))
                put("propertyId", c.getString(8) ?: JSONObject.NULL); put("clientId", c.getString(9) ?: JSONObject.NULL)
                put("dealId", c.getString(10) ?: JSONObject.NULL); put("createdAt", c.getString(11))
                put("revision", c.getInt(12))
            })
        }
        return result
    }

    fun archiveMediaAsset(id: String) {
        val db = writableDatabase
        val now = Instant.now().toString()
        val row = db.rawQuery(
            "SELECT file_name,stored_name,mime_type,file_size,category,description,property_id,client_id,deal_id,created_at,revision FROM media_assets WHERE id=? AND deleted_at IS NULL",
            arrayOf(id)
        ).use { c ->
            if (c.moveToFirst()) Array<Any?>(11) { i -> when (i) {
                0 -> c.getString(0); 1 -> c.getString(1); 2 -> c.getString(2); 3 -> c.getLong(3)
                4 -> c.getString(4); 5 -> c.getString(5); 6 -> c.getString(6); 7 -> c.getString(7)
                8 -> c.getString(8); 9 -> c.getString(9); else -> c.getInt(10)
            } } else null
        } ?: return
        val revision = (row[10] as Int) + 1
        val payload = JSONObject().apply {
            put("id", id); put("fileName", row[0] as String); put("storedName", row[1] as String)
            put("mimeType", row[2] as String); put("fileSize", row[3] as Long)
            put("category", row[4] as String); put("description", row[5] as String)
            put("propertyId", row[6] ?: JSONObject.NULL); put("clientId", row[7] ?: JSONObject.NULL)
            put("dealId", row[8] ?: JSONObject.NULL); put("createdAt", row[9] as String); put("deletedAt", now)
        }
        db.beginTransaction()
        try {
            db.execSQL("UPDATE media_assets SET revision=?,deleted_at=? WHERE id=?", arrayOf<Any?>(revision, now, id))
            addJournal(db, id, "media_asset", "delete", revision, revision - 1, payload, now)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }


    fun registerTrustedSyncPeer(peerId: String, name: String, platform: String) {
        require(peerId.isNotBlank() && peerId != getSyncDeviceId() && name.isNotBlank() && platform.isNotBlank())
        val db = writableDatabase
        val now = Instant.now().toString()
        db.beginTransaction()
        try {
            val updated = db.update("sync_devices", ContentValues().apply {
                put("device_name", name); put("platform", platform); put("trusted", 1); put("last_seen_at", now)
            }, "device_id=?", arrayOf(peerId))
            if (updated == 0) {
                db.insertOrThrow("sync_devices", null, ContentValues().apply {
                    put("device_id", peerId); put("device_name", name); put("platform", platform)
                    put("trusted", 1); put("first_seen_at", now); put("last_seen_at", now)
                })
            }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    fun revokeTrustedSyncPeer(peerId: String) {
        require(peerId.isNotBlank() && peerId != getSyncDeviceId())
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.execSQL("UPDATE sync_devices SET trusted=0 WHERE device_id=?", arrayOf(peerId))
            db.execSQL("DELETE FROM sync_peer_state WHERE peer_device_id=?", arrayOf(peerId))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    fun exportPendingSyncChangesForPeer(peerId: String, limit: Int = 200): JSONArray {
        require(peerId.isNotBlank() && peerId != getSyncDeviceId() && limit in 1..1000)
        val trusted = readableDatabase.rawQuery("SELECT trusted FROM sync_devices WHERE device_id=?", arrayOf(peerId)).use { c -> c.moveToFirst() && c.getInt(0) == 1 }
        require(trusted) { "Peer is not paired." }
        val result = JSONArray()
        readableDatabase.rawQuery("""SELECT c.change_id,c.record_id,c.operation,c.revision,c.payload_json,c.created_at,
            c.source_device_id,c.entity_type,c.base_revision,c.journal_version
            FROM sync_changes c LEFT JOIN sync_peer_ack a ON a.change_id=c.change_id AND a.peer_device_id=?
            WHERE a.change_id IS NULL AND c.journal_version=2 AND c.entity_type IN ('contact','property','deal','ledger_entry','meeting') AND c.source_device_id=?
            ORDER BY c.created_at,c.change_id LIMIT ?""",
            arrayOf(peerId,getSyncDeviceId(),limit.toString())).use { c ->
            while (c.moveToNext()) result.put(JSONObject().apply {
                put("changeId",c.getString(0)); put("recordId",c.getString(1)); put("operation",c.getString(2))
                put("revision",c.getInt(3)); put("payload",JSONObject(c.getString(4))); put("createdAt",c.getString(5))
                put("sourceDeviceId",c.getString(6)); put("entityType",c.getString(7)); put("baseRevision",c.getInt(8)); put("journalVersion",c.getInt(9))
            })
        }
        return result
    }

    fun acknowledgeSyncChangesForPeer(peerId: String, ids: List<String>) {
        require(peerId.isNotBlank() && peerId != getSyncDeviceId() && ids.size <= 1000 && ids.all { it.isNotBlank() })
        val db = writableDatabase
        val trusted = db.rawQuery("SELECT trusted FROM sync_devices WHERE device_id=?", arrayOf(peerId)).use { c -> c.moveToFirst() && c.getInt(0) == 1 }
        require(trusted) { "Peer is not paired." }
        val now = Instant.now().toString()
        db.beginTransaction()
        try {
            ids.distinct().forEach { id ->
                db.execSQL("""INSERT OR IGNORE INTO sync_peer_ack(change_id,peer_device_id,acknowledged_at)
                    SELECT change_id,?,? FROM sync_changes WHERE change_id=? AND source_device_id=?""",
                    arrayOf(peerId,now,id,getSyncDeviceId()))
            }
            db.execSQL("INSERT OR REPLACE INTO sync_peer_state(peer_device_id,last_sync_at,last_error) VALUES(?,?,NULL)", arrayOf(peerId,now))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    fun pendingChangeCount(): Int = readableDatabase.rawQuery("""
        SELECT COUNT(*) FROM sync_changes c
        WHERE c.journal_version=2 AND c.source_device_id=(SELECT value FROM app_metadata WHERE key='device_id')
          AND c.entity_type IN ('contact','property','deal','ledger_entry','meeting')
          AND (
            NOT EXISTS (SELECT 1 FROM sync_devices p WHERE p.device_id<>(SELECT value FROM app_metadata WHERE key='device_id') AND p.trusted=1)
            OR EXISTS (SELECT 1 FROM sync_devices p WHERE p.device_id<>(SELECT value FROM app_metadata WHERE key='device_id') AND p.trusted=1
              AND NOT EXISTS (SELECT 1 FROM sync_peer_ack a WHERE a.change_id=c.change_id AND a.peer_device_id=p.device_id))
          )
    """.trimIndent(), null).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

    // One-time restoration of the December 2026 legacy backup. Existing local records are never replaced.
    fun importLegacyBackup(backup: JSONObject): Int {
        val db = writableDatabase
        val imported = db.rawQuery("SELECT value FROM app_metadata WHERE key='legacy_backup_imported'", null)
            .use { it.moveToFirst() && it.getString(0) == "yes" }
        if (imported) return 0
        val existing = db.rawQuery("SELECT COUNT(*) FROM records", null).use { it.moveToFirst() && it.getInt(0) > 0 }
        if (existing) return 0
        val now = Instant.now().toString()
        fun legacyId(type: String, id: String) = "legacy:$type:$id"
        fun text(row: JSONObject, key: String) = row.optString(key).takeUnless { it == "null" } ?: ""
        fun recordData(type: String, row: JSONObject): JSONObject {
            val out = JSONObject(row.toString())
            out.put("legacyData", JSONObject(row.toString()))
            when (type) {
                "contact" -> {
                    out.put("role", text(row, "type"))
                    out.put("address", text(row, "location"))
                }
                "property" -> {
                    out.put("category", text(row, "ptype"))
                    out.put("area", text(row, "size"))
                    out.put("areaUnit", "Marla")
                    out.put("listingType", if (text(row, "status") == "Rented") "For Rent" else "For Sale")
                    out.put("ownerName", "")
                    out.put("description", text(row, "notes"))
                    out.put("owner", if (text(row, "owner").isBlank()) "" else legacyId("contact", text(row, "owner")))
                    out.put("tenant", if (text(row, "tenant").isBlank()) "" else legacyId("contact", text(row, "tenant")))
                }
                "deal" -> {
                    out.put("title", "${text(row, "kind")} deal — property ${text(row, "property")}")
                    out.put("dealType", text(row, "kind"))
                    out.put("property", if (text(row, "property").isBlank()) "" else legacyId("property", text(row, "property")))
                    out.put("client", if (text(row, "client").isBlank()) "" else legacyId("contact", text(row, "client")))
                    out.put("amount", text(row, "value"))
                    out.put("commission", text(row, "amount"))
                    out.put("status", "Completed")
                }
                "ledger_entry" -> {
                    out.put("entryType", text(row, "dir"))
                    out.put("title", text(row, "party").ifBlank { text(row, "cat") })
                    out.put("category", text(row, "cat"))
                    out.put("paymentDate", text(row, "date"))
                    out.put("paymentMethod", text(row, "method"))
                    out.put("reference", text(row, "property"))
                }
            }
            return out
        }
        val rows = listOf(
            Triple("contacts", "contact", "contacts"),
            Triple("properties", "property", "properties"),
            Triple("deals", "deal", "deals"),
            Triple("ledger", "ledger_entry", "ledger")
        )
        var count = 0
        db.beginTransaction()
        try {
            rows.forEach { (_, type, key) ->
                val array = backup.optJSONArray(key) ?: JSONArray()
                for (index in 0 until array.length()) {
                    val legacy = array.optJSONObject(index) ?: continue
                    val oldId = text(legacy, "id")
                    if (oldId.isBlank()) continue
                    val id = legacyId(type, oldId)
                    val data = recordData(type, legacy)
                    val payload = JSONObject().apply {
                        put("id", id); put("recordType", type); put("data", data)
                        put("createdAt", now); put("updatedAt", now); put("deletedAt", JSONObject.NULL)
                    }
                    db.insertOrThrow("records", null, ContentValues().apply {
                        put("id", id); put("record_type", type); put("legacy_id", oldId)
                        put("data_json", data.toString()); put("revision", 1)
                        put("created_at", now); put("updated_at", now); putNull("deleted_at")
                    })
                    addJournal(db, id, type, "upsert", 1, 0, payload, now)
                    count++
                }
            }
            val media = backup.optJSONArray("mediaNames") ?: JSONArray()
            db.insertWithOnConflict("app_metadata", null, ContentValues().apply {
                put("key", "legacy_media_names"); put("value", media.toString())
            }, SQLiteDatabase.CONFLICT_REPLACE)
            db.insertWithOnConflict("app_metadata", null, ContentValues().apply {
                put("key", "legacy_backup_imported"); put("value", "yes")
            }, SQLiteDatabase.CONFLICT_REPLACE)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
        return count
    }

    private fun addJournal(db: SQLiteDatabase, id: String, type: String, operation: String,
                           revision: Int, baseRevision: Int, payload: JSONObject, now: String) {
        val deviceId = db.rawQuery("SELECT value FROM app_metadata WHERE key='device_id'", null).use { c ->
            if (c.moveToFirst()) c.getString(0) else UUID.randomUUID().toString()
        }
        val values = ContentValues().apply {
            put("change_id", UUID.randomUUID().toString()); put("record_id", id)
            put("operation", operation); put("revision", revision); put("payload_json", payload.toString())
            put("created_at", now); put("source_device_id", deviceId); put("entity_type", type)
            put("base_revision", baseRevision); put("journal_version", 2)
        }
        db.insertOrThrow("sync_changes", null, values)
    }
}
