package pk.chishtisons.realestate

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.util.UUID

class AppDatabase(context: Context) : SQLiteOpenHelper(
    context,
    "chishti-sons-mobile.sqlite",
    null,
    DATABASE_VERSION
) {
    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE records (
                id TEXT PRIMARY KEY NOT NULL,
                record_type TEXT NOT NULL,
                legacy_id TEXT,
                data_json TEXT NOT NULL,
                revision INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                deleted_at TEXT
            )
        """.trimIndent())
        db.execSQL("""
            CREATE TABLE sync_changes (
                change_id TEXT PRIMARY KEY NOT NULL,
                record_id TEXT NOT NULL,
                operation TEXT NOT NULL,
                revision INTEGER NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                source_device_id TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                base_revision INTEGER NOT NULL,
                journal_version INTEGER NOT NULL DEFAULT 2,
                acknowledged_at TEXT
            )
        """.trimIndent())
        db.execSQL("""
            CREATE TABLE sync_devices (
                device_id TEXT PRIMARY KEY NOT NULL,
                device_name TEXT NOT NULL,
                platform TEXT NOT NULL,
                trusted INTEGER NOT NULL DEFAULT 0,
                first_seen_at TEXT NOT NULL,
                last_seen_at TEXT NOT NULL
            )
        """.trimIndent())
        db.execSQL("""
            CREATE TABLE sync_conflicts (
                conflict_id TEXT PRIMARY KEY NOT NULL,
                entity_type TEXT NOT NULL,
                record_id TEXT NOT NULL,
                local_payload_json TEXT NOT NULL,
                remote_payload_json TEXT NOT NULL,
                detected_at TEXT NOT NULL,
                resolved_at TEXT,
                resolution TEXT
            )
        """.trimIndent())
        db.execSQL("""
            CREATE TABLE app_metadata (
                key TEXT PRIMARY KEY NOT NULL,
                value TEXT NOT NULL
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX idx_records_type_updated ON records(record_type, updated_at)")
        db.execSQL("CREATE INDEX idx_sync_changes_pending ON sync_changes(acknowledged_at, created_at)")
        db.execSQL("INSERT INTO app_metadata(key,value) VALUES('schema_version','1')")
        db.execSQL("INSERT INTO app_metadata(key,value) VALUES('device_id','${UUID.randomUUID()}')")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Additive migrations only. Never drop user records during an app update.
    }

    fun activeRecordCount(type: String): Int {
        readableDatabase.rawQuery(
            "SELECT COUNT(*) FROM records WHERE record_type=? AND deleted_at IS NULL",
            arrayOf(type)
        ).use { cursor ->
            return if (cursor.moveToFirst()) cursor.getInt(0) else 0
        }
    }

    companion object {
        private const val DATABASE_VERSION = 1
    }
}
