package pk.chishtisons.realestate

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONObject
import java.time.Instant
import java.util.UUID

data class AppRecord(
    val id: String,
    val type: String,
    val data: JSONObject,
    val updatedAt: String
)

class AppDatabase(context: Context) : SQLiteOpenHelper(context, "chishti-sons-mobile.sqlite", null, 3) {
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
        db.execSQL("INSERT INTO app_metadata(key,value) VALUES('schema_version','2')")
        db.execSQL("INSERT INTO app_metadata(key,value) VALUES('device_id','${UUID.randomUUID()}')")
        createExtendedSyncTables(db)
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

    fun pendingChangeCount(): Int = readableDatabase.rawQuery(
        "SELECT COUNT(*) FROM sync_changes WHERE acknowledged_at IS NULL", null
    ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }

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
