package pk.chishtisons.realestate

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val database = AppDatabase(applicationContext)
        database.writableDatabase // Create and validate the local database on first launch.
        setContent { ChishtiApp(database) }
    }
}

private val Navy = Color(0xFF14283F)
private val Teal = Color(0xFF168C83)
private val Muted = Color(0xFF718096)

@Composable
private fun ChishtiApp(database: AppDatabase) {
    MaterialTheme(colorScheme = lightColorScheme(
        primary = Navy,
        secondary = Teal,
        background = Color(0xFFF4F6F8),
        surface = Color.White
    )) {
        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(20.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                item {
                    Text("CHISHTI & SONS", color = Teal, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                    Text("Real Estate Manager", color = Navy, fontSize = 27.sp, fontWeight = FontWeight.Bold)
                    Text("Your business, available offline.", color = Muted, fontSize = 14.sp)
                }
                item {
                    Card(
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = Navy)
                    ) {
                        Column(Modifier.padding(20.dp)) {
                            Text("DEVICE STATUS", color = Color(0xFFB9D8D8), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(8.dp))
                            Text("Local database ready", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                            Text("Offline-first • Android 17 ready • Sync not connected", color = Color(0xFFD5DFE8), fontSize = 12.sp)
                        }
                    }
                }
                item {
                    Text("WORKSPACE", color = Muted, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                }
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        ModuleCard("Properties", "Property listings and availability", database.activeRecordCount("property").toString())
                        ModuleCard("Clients", "Buyers, sellers, landlords and tenants", database.activeRecordCount("contact").toString())
                        ModuleCard("Deals", "Sales, rentals and deal progress", database.activeRecordCount("deal").toString())
                        ModuleCard("Finance", "Manual income, expenses and payments", database.activeRecordCount("ledger_entry").toString())
                        ModuleCard("Meetings", "Visits, calls and follow-ups", database.activeRecordCount("meeting").toString())
                        ModuleCard("Documents & Media", "Photos, videos and documents", "0")
                    }
                }
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = Color.White)) {
                        Column(Modifier.padding(16.dp)) {
                            Text("DEVICE SYNCHRONISATION", color = Navy, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(6.dp))
                            Text("Pairing and data transfer will be enabled after the Windows LAN service and secure Android client are implemented and tested.", color = Muted, fontSize = 13.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ModuleCard(title: String, description: String, count: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 15.dp),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(Modifier.weight(1f)) {
                Text(title, color = Navy, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                Text(description, color = Muted, fontSize = 12.sp)
            }
            Text(count, color = Teal, fontWeight = FontWeight.Bold)
        }
    }
}
