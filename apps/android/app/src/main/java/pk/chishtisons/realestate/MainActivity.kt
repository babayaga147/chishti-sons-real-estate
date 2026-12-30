package pk.chishtisons.realestate

import android.app.Activity
import android.content.ContentValues
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import android.widget.Toast
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val database = AppDatabase(applicationContext)
        database.writableDatabase
        setContent { ChishtiLaunch(database, ::copyPickedFile) }
    }

    private fun copyPickedFile(uri: Uri): Pair<String, String>? {
        return try {
            val name = contentResolver.query(uri, null, null, null, null)?.use { c ->
                val index = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
                if (c.moveToFirst() && index >= 0) c.getString(index) else "attachment"
            } ?: "attachment"
            val safeName = name.replace(Regex("[^A-Za-z0-9._-]"), "_")
            val target = File(filesDir, "managed_media/${System.currentTimeMillis()}_$safeName")
            target.parentFile?.mkdirs()
            contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(target).use { output -> input.copyTo(output) }
            } ?: return null
            Pair(target.absolutePath, name)
        } catch (_: Exception) { null }
    }
}

private val Navy = Color(0xFF14283F)
private val Teal = Color(0xFF168C83)
private val Muted = Color(0xFF718096)
private val moduleTypes = mapOf(
    "Properties" to "property", "Clients" to "contact", "Deals" to "deal",
    "Finance" to "ledger_entry", "Meetings" to "meeting", "Documents & Media" to "media_asset"
)
private val moduleDescriptions = mapOf(
    "Properties" to "Listings, availability and property details",
    "Clients" to "Buyers, sellers, landlords and tenants",
    "Deals" to "Sales, rentals, commissions and deal progress",
    "Finance" to "Manual income, expenses, payments and balances",
    "Meetings" to "Appointments, visits and follow-ups",
    "Documents & Media" to "Locally stored photos, videos and documents"
)

@Composable
private fun ChishtiLaunch(database: AppDatabase, copyFile: (Uri) -> Pair<String, String>?) {
    var showIntro by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(2800); showIntro = false }
    AnimatedContent(targetState = showIntro, label = "launch-intro", transitionSpec = {
        fadeIn(tween(450)) togetherWith fadeOut(tween(350))
    }) { isIntro -> if (isIntro) BrickIntroScreen() else ChishtiApp(database, copyFile) }
}

@Composable
private fun BrickIntroScreen() {
    val progress by animateFloatAsState(1f, animationSpec = tween(1900), label = "brick-layers")
    Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center,
        horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally) {
        Canvas(Modifier.size(190.dp, 160.dp)) {
            val rows = 6; val cols = 5; val gap = 5.dp.toPx()
            val bw = (size.width - gap * (cols - 1)) / cols
            val bh = (size.height - gap * (rows - 1)) / rows
            for (row in 0 until rows) for (col in 0 until cols) {
                val n = row * cols + col
                val reveal = ((progress - n.toFloat() / (rows * cols)) / 0.28f).coerceIn(0f, 1f)
                if (reveal > 0f) {
                    val offsetX = if (row % 2 == 0) 0f else bw / 2
                    drawRoundRect(
                        color = (if ((row + col) % 3 == 0) Teal else Color(0xFFB66A43)).copy(alpha = reveal),
                        topLeft = Offset(col * (bw + gap) - offsetX, row * (bh + gap) + (1f - reveal) * 16.dp.toPx()),
                        size = Size(bw, bh), cornerRadius = androidx.compose.ui.geometry.CornerRadius(4.dp.toPx())
                    )
                }
            }
            drawLine(Navy.copy(alpha = progress), Offset(size.width * .12f, size.height * .30f),
                Offset(size.width * .50f, size.height * .04f), strokeWidth = 7.dp.toPx())
            drawLine(Navy.copy(alpha = progress), Offset(size.width * .50f, size.height * .04f),
                Offset(size.width * .88f, size.height * .30f), strokeWidth = 7.dp.toPx())
        }
        Spacer(Modifier.height(26.dp))
        Text("CHISHTI & SONS", color = Navy, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 2.sp)
        Text("REAL ESTATE MANAGER", color = Teal, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
        Spacer(Modifier.height(24.dp))
        LinearProgressIndicator(progress = { progress }, modifier = Modifier.width(150.dp), color = Teal)
        Spacer(Modifier.height(10.dp))
        Text("Building your workspace…", color = Muted, fontSize = 12.sp)
    }
}
@Composable
private fun ChishtiApp(database: AppDatabase, copyFile: (Uri) -> Pair<String, String>?) {
    var selected by remember { mutableStateOf("Dashboard") }
    var refresh by remember { mutableIntStateOf(0) }
    var editing by remember { mutableStateOf<AppRecord?>(null) }
    var showForm by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    var lastBackAt by remember { mutableLongStateOf(0L) }
    val context = LocalContext.current
    BackHandler {
        when {
            showForm -> showForm = false
            notice.isNotBlank() -> notice = ""
            selected != "Dashboard" -> { selected = "Dashboard"; lastBackAt = 0L }
            SystemClock.elapsedRealtime() - lastBackAt < 2000L -> (context as? Activity)?.finish()
            else -> { lastBackAt = SystemClock.elapsedRealtime(); Toast.makeText(context, "Press back again to exit", Toast.LENGTH_SHORT).show() }
        }
    }
    val pickFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            val saved = copyFile(uri)
            if (saved != null) {
                val json = JSONObject().apply {
                    put("name", saved.second); put("filePath", saved.first)
                    put("fileType", saved.second.substringAfterLast('.', "file"))
                    put("notes", "Imported on this device")
                }
                database.saveRecord("media_asset", null, json)
                val mediaFile = File(saved.first)
                database.saveMediaAsset(
                    fileName = saved.second,
                    storedName = mediaFile.name,
                    localPath = saved.first,
                    mimeType = context.contentResolver.getType(uri) ?: "application/octet-stream",
                    fileSize = mediaFile.length(),
                    category = saved.second.substringAfterLast('.', "file").lowercase(),
                    description = "Imported on this device"
                )
                refresh++
                notice = "File copied into app storage."
            } else notice = "Could not import this file."
        }
    }
    MaterialTheme(colorScheme = lightColorScheme(primary = Navy, secondary = Teal,
        background = Color(0xFFF4F6F8), surface = Color.White)) {
        Scaffold(
            topBar = {
                Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
                    Text("Chishti and sons Real Estate and Construction", color = Navy, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                    if (selected != "Dashboard") TextButton(onClick = { selected = "Dashboard" }) { Text("← Dashboard") }
                }
            },
            floatingActionButton = {
                if (selected in moduleTypes.keys && selected != "Documents & Media") {
                    FloatingActionButton(onClick = { editing = null; showForm = true }) { Text("+", fontSize = 26.sp) }
                }
            },
            bottomBar = {
                if (selected != "Dashboard") {
                    NavigationBar {
                        NavigationBarItem(selected = selected == "Dashboard", onClick = { selected = "Dashboard" },
                            icon = { Text("⌂") }, label = { Text("Home") })
                        NavigationBarItem(selected = false, onClick = { selected = "Properties" },
                            icon = { Text("▦") }, label = { Text("Properties") })
                        NavigationBarItem(selected = false, onClick = { selected = "Clients" },
                            icon = { Text("♙") }, label = { Text("Clients") })
                    }
                }
            }
        ) { padding ->
            AnimatedContent(targetState = selected, label = "module-slide",
                transitionSpec = {
                    (slideInHorizontally { it / 6 } + fadeIn(tween(240))) togetherWith
                        (slideOutHorizontally { -it / 10 } + fadeOut(tween(180)))
                }) { screen ->
                if (screen == "Dashboard") {
                    DashboardScreen(database, refresh, Modifier.padding(padding)) { selected = it }
                } else if (screen == "Device Sync") {
                    DeviceSyncScreen(database, Modifier.padding(padding))
                } else if (screen == "Documents & Media") {
                    RecordsScreen(database, screen, refresh, Modifier.padding(padding),
                        onEdit = { editing = it; showForm = true },
                        onArchive = { database.archiveRecord(it); refresh++ },
                        onImport = { pickFile.launch(arrayOf("*/*")) })
                } else {
                    RecordsScreen(database, screen, refresh, Modifier.padding(padding),
                        onEdit = { editing = it; showForm = true },
                        onArchive = { database.archiveRecord(it); refresh++ },
                        onImport = null)
                }
            }
        }
    }
    if (showForm && selected in moduleTypes.keys) {
        RecordDialog(selected, editing, onDismiss = { showForm = false }) { json ->
            database.saveRecord(moduleTypes.getValue(selected), editing?.id, json)
            refresh++
            showForm = false
            notice = "Saved on this phone."
        }
    }
    if (notice.isNotBlank()) {
        AlertDialog(onDismissRequest = { notice = "" }, confirmButton = {
            TextButton(onClick = { notice = "" }) { Text("OK") }
        }, title = { Text("Chishti & Sons") }, text = { Text(notice) })
    }
}

@Composable
private fun DashboardScreen(database: AppDatabase, refresh: Int, modifier: Modifier, onOpen: (String) -> Unit) {
    Column(modifier.fillMaxSize()) {
        LazyColumn(contentPadding = PaddingValues(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Navy)) {
                    Column(Modifier.padding(20.dp)) {
                        Text("OFFLINE WORKSPACE", color = Color(0xFFB9D8D8), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Text("Your business, on this device.", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Text("Local records: ${database.totalActiveCount()}  •  Pending sync changes: ${database.pendingChangeCount()}",
                            color = Color(0xFFD5DFE8), fontSize = 12.sp)
                    }
                }
            }
            item {
                val contacts = database.listRecords("contact")
                val properties = database.listRecords("property")
                val deals = database.listRecords("deal")
                val finance = database.listRecords("ledger_entry")
                val monthPrefix = java.time.LocalDate.now().toString().substring(0, 7)
                fun amount(json: JSONObject, key: String): Double = json.optString(key).replace(",", "").toDoubleOrNull() ?: 0.0
                fun money(value: Double) = "Rs " + "%,.0f".format(java.util.Locale.US, value)
                val rentedProperties = properties.filter { it.data.optString("status").equals("Rented", true) }
                val activeRentDeals = deals.filter { it.data.optString("dealType").equals("Rental", true) && !it.data.optString("status").equals("Cancelled", true) }
                val rentedCount = maxOf(rentedProperties.size, activeRentDeals.size)
                val monthlyRent = rentedProperties.sumOf { amount(it.data, "monthlyRent") } + activeRentDeals.sumOf { amount(it.data, "monthlyRent") }
                val earned = deals.sumOf { amount(it.data, "commission") } + database.listCommissions().sumOf { amount(it.optJSONObject("data") ?: JSONObject(), "totalCommission") }
                val received = finance.filter { it.data.optString("entryType") == "Commission received" }.sumOf { amount(it.data, "paidAmount").let { v -> if (v > 0) v else amount(it.data, "amount") } }
                val pending = (earned - received).coerceAtLeast(0.0)
                val incomeMonth = finance.filter { it.data.optString("entryType") in listOf("Income", "Commission received") && (it.data.optString("paymentDate").startsWith(monthPrefix) || it.data.optString("dueDate").startsWith(monthPrefix)) }.sumOf { amount(it.data, "paidAmount").let { v -> if (v > 0) v else amount(it.data, "amount") } }
                val expenseMonth = finance.filter { it.data.optString("entryType") == "Expense" && (it.data.optString("paymentDate").startsWith(monthPrefix) || it.data.optString("dueDate").startsWith(monthPrefix)) }.sumOf { amount(it.data, "paidAmount").let { v -> if (v > 0) v else amount(it.data, "amount") } }
                val stats = listOf(
                    "Contacts" to contacts.size.toString(), "Properties" to properties.size.toString(),
                    "Rented out" to rentedCount.toString(), "Rent we collect / month" to money(monthlyRent),
                    "Rent still due this month" to "Rs 0*", "Commission earned (total)" to money(earned),
                    "Commission received" to money(received), "Commission pending" to money(pending),
                    "Income this month" to money(incomeMonth), "Expenses this month" to money(expenseMonth),
                    "Net this month" to money(incomeMonth - expenseMonth)
                )
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Text("BUSINESS OVERVIEW", color = Navy, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    stats.chunked(2).forEach { pair ->
                        Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                            pair.forEach { (label, value) ->
                                Card(modifier = Modifier.weight(1f), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                                    Column(Modifier.padding(13.dp)) {
                                        Text(label, color = Muted, fontSize = 11.sp)
                                        Text(value, color = Navy, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                    Text("*Rent due is zero until rent collection tracking is implemented.", color = Muted, fontSize = 10.sp)
                }
            }
            item { Text("WORKSPACE MODULES", color = Muted, fontSize = 12.sp, fontWeight = FontWeight.Bold) }
            items(moduleTypes.keys.toList()) { module ->
                Card(onClick = { onOpen(module) }, modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(15.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                    Row(Modifier.animateContentSize().padding(16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(module, color = Navy, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                            Text(moduleDescriptions[module] ?: "", color = Muted, fontSize = 12.sp)
                        }
                        Text(database.activeRecordCount(moduleTypes.getValue(module)).toString() + "  ›",
                            color = Teal, fontWeight = FontWeight.Bold)
                    }
                }
            }
            item {
                Card(onClick = { onOpen("Device Sync") }, modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = Navy), shape = RoundedCornerShape(15.dp)) {
                    Column(Modifier.padding(18.dp)) {
                        Text("DEVICE SYNCHRONISATION", color = Color(0xFFB9D8D8), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(6.dp))
                        Text("Pair with your Windows PC", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                        Text("Secure local Wi-Fi connection · Pending changes: ${database.pendingChangeCount()}",
                            color = Color(0xFFD5DFE8), fontSize = 12.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun RecordsScreen(database: AppDatabase, module: String, refresh: Int, modifier: Modifier,
                          onEdit: (AppRecord) -> Unit, onArchive: (AppRecord) -> Unit,
                          onImport: (() -> Unit)?) {
    val records = remember(module, refresh) { database.listRecords(moduleTypes.getValue(module)) }
    var query by remember { mutableStateOf("") }
    var commissionTarget by remember { mutableStateOf<AppRecord?>(null) }
    var paymentTarget by remember { mutableStateOf<AppRecord?>(null) }
    var commissionAmount by remember { mutableStateOf("") }
    var commissionPayer by remember { mutableStateOf("Buyer") }
    var coAgentName by remember { mutableStateOf("") }
    var coAgentShare by remember { mutableStateOf("") }
    var paymentAmount by remember { mutableStateOf("") }
    var paymentDate by remember { mutableStateOf(java.time.LocalDate.now().toString()) }
    var paymentMethod by remember { mutableStateOf("Cash") }
    var paymentReference by remember { mutableStateOf("") }
    var paymentNotes by remember { mutableStateOf("") }
    var sidecarRefresh by remember { mutableIntStateOf(0) }
    var sidecarError by remember { mutableStateOf("") }
    val filtered = records.filter { record ->
        record.data.toString().contains(query, ignoreCase = true)
    }
    Column(modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        OutlinedTextField(query, { query = it }, modifier = Modifier.fillMaxWidth(),
            label = { Text("Search ${module.lowercase()}") }, singleLine = true)
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("${filtered.size} active records", color = Muted, fontSize = 13.sp)
            if (onImport != null) TextButton(onClick = onImport) { Text("＋ Import file") }
        }
        LazyColumn(contentPadding = PaddingValues(bottom = 90.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(filtered, key = { it.id }) { record ->
                val heading = firstValue(record.data, listOf("title", "name", "subject", "description", "category"), module.removeSuffix("s"))
                val details = record.data.keys().asSequence().filter { it !in listOf("title", "name", "subject", "description") }
                    .mapNotNull { key -> record.data.optString(key).takeIf { it.isNotBlank() && it != "null" }?.let { "${key.replaceFirstChar { c -> c.uppercase() }}: $it" } }
                    .take(4).joinToString("  •  ")
                Card(shape = RoundedCornerShape(15.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                    Column(Modifier.fillMaxWidth().padding(15.dp)) {
                        Text(heading, color = Navy, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        if (details.isNotBlank()) Text(details, color = Muted, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TextButton(onClick = { onEdit(record) }) { Text("Edit") }
                            TextButton(onClick = { onArchive(record) }) { Text("Archive", color = Color(0xFFB45309)) }
                        }
                        if (module == "Deals") {
                            TextButton(onClick = {
                                val saved = database.listCommissions().firstOrNull { it.optString("dealId") == record.id }?.optJSONObject("data")
                                commissionAmount = saved?.optString("commissionAmount").orEmpty()
                                commissionPayer = saved?.optString("payer")?.takeIf { it.isNotBlank() } ?: "Buyer"
                                coAgentName = saved?.optString("coAgentName").orEmpty()
                                coAgentShare = saved?.optString("coAgentShare").orEmpty()
                                commissionTarget = record; sidecarError = ""
                            }) { Text("Commission") }
                        }
                        if (module == "Finance") {
                            TextButton(onClick = {
                                paymentAmount = ""; paymentDate = java.time.LocalDate.now().toString()
                                paymentMethod = "Cash"; paymentReference = ""; paymentNotes = ""
                                paymentTarget = record; sidecarError = ""
                            }) { Text("Payment history") }
                            Text("Recorded instalments: " + database.listFinancePayments(record.id).size, color = Muted, fontSize = 12.sp)
                        }
                    }
                }
            }
            if (filtered.isEmpty()) item {
                Text(if (query.isBlank()) "No records yet. Tap + to add the first one."
                    else "No matching records.", color = Muted, modifier = Modifier.padding(18.dp))
            }
        }
    }

    commissionTarget?.let { target ->
        AlertDialog(onDismissRequest = { commissionTarget = null },
            title = { Text("Deal commission") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(commissionAmount, { commissionAmount = it }, label = { Text("Total commission (PKR)") })
                    Text("Payer")
                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        listOf("Buyer", "Seller", "Both").forEach { choice ->
                            FilterChip(selected = commissionPayer == choice, onClick = { commissionPayer = choice }, label = { Text(choice) })
                        }
                    }
                    OutlinedTextField(coAgentName, { coAgentName = it }, label = { Text("Co-agent name") })
                    OutlinedTextField(coAgentShare, { coAgentShare = it }, label = { Text("Co-agent share (PKR)") })
                    if (sidecarError.isNotBlank()) Text(sidecarError, color = MaterialTheme.colorScheme.error)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val total = commissionAmount.toBigDecimalOrNull()
                    val share = coAgentShare.ifBlank { "0" }.toBigDecimalOrNull()
                    if (total == null || total < java.math.BigDecimal.ZERO || share == null || share < java.math.BigDecimal.ZERO || share > total) {
                        sidecarError = "Enter valid commission and co-agent amounts."
                    } else {
                        database.saveCommission(target.id, JSONObject().apply {
                            put("commissionAmount", total.toPlainString()); put("payer", commissionPayer)
                            put("coAgentName", coAgentName); put("coAgentShare", share.toPlainString())
                            put("agencyRetained", total.subtract(share).toPlainString())
                        })
                        commissionTarget = null
                    }
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { commissionTarget = null }) { Text("Cancel") } }
        )
    }

    paymentTarget?.let { target ->
        val payments = remember(target.id, sidecarRefresh) { database.listFinancePayments(target.id) }
        AlertDialog(onDismissRequest = { paymentTarget = null },
            title = { Text("Payment history") },
            text = {
                Column(Modifier.heightIn(max = 520.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val paidTotal = payments.fold(java.math.BigDecimal.ZERO) { sum, payment -> sum.add(payment.optString("amount").toBigDecimalOrNull() ?: java.math.BigDecimal.ZERO) }
                    val entryTotal = target.data.optString("amount").toBigDecimalOrNull() ?: java.math.BigDecimal.ZERO
                    val remaining = entryTotal.subtract(paidTotal).max(java.math.BigDecimal.ZERO)
                    Text("Paid: PKR ${paidTotal.toPlainString()}  •  Remaining: PKR ${remaining.toPlainString()}", color = Teal, fontWeight = FontWeight.SemiBold)
                    if (payments.isEmpty()) Text("No individual payments recorded.")
                    payments.forEach { payment ->
                        Text("PKR " + payment.optString("amount") + " · " + payment.optString("paymentDate") + " · " + payment.optString("paymentMethod"))
                        TextButton(onClick = { database.archiveFinancePayment(payment.optString("id")); sidecarRefresh++ }) { Text("Remove payment") }
                    }
                    HorizontalDivider()
                    OutlinedTextField(paymentAmount, { paymentAmount = it }, label = { Text("Amount (PKR)") })
                    OutlinedTextField(paymentDate, { paymentDate = it }, label = { Text("Date YYYY-MM-DD") })
                    OutlinedTextField(paymentMethod, { paymentMethod = it }, label = { Text("Method: Cash, Bank transfer, Cheque, Online, Other") })
                    OutlinedTextField(paymentReference, { paymentReference = it }, label = { Text("Reference") })
                    OutlinedTextField(paymentNotes, { paymentNotes = it }, label = { Text("Notes (optional)") })
                    if (sidecarError.isNotBlank()) Text(sidecarError, color = MaterialTheme.colorScheme.error)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    try {
                        database.saveFinancePayment(target.id, paymentAmount, paymentDate, paymentMethod, paymentReference, paymentNotes)
                        sidecarRefresh++; paymentAmount = ""; paymentReference = ""; paymentNotes = ""; sidecarError = ""
                    } catch (e: Exception) { sidecarError = e.message ?: "Check payment details." }
                }) { Text("Add payment") }
            },
            dismissButton = { TextButton(onClick = { paymentTarget = null }) { Text("Close") } }
        )
    }
}

private fun firstValue(json: JSONObject, keys: List<String>, fallback: String): String {
    for (key in keys) json.optString(key).takeIf { it.isNotBlank() && it != "null" }?.let { return it }
    return fallback
}

private data class FieldSpec(val key: String, val label: String, val options: List<String> = emptyList())

private fun fieldsFor(module: String): List<FieldSpec> = when (module) {
    "Properties" -> listOf(
        FieldSpec("title", "Property title *"), FieldSpec("category", "Category", listOf("House", "Plot", "Apartment", "Commercial")),
        FieldSpec("listingType", "Listing type", listOf("For Sale", "For Rent")), FieldSpec("location", "Location *"),
        FieldSpec("area", "Area / size *"), FieldSpec("areaUnit", "Area unit", listOf("Marla", "Kanal", "Square Feet", "Square Yards")),
        FieldSpec("price", "Price (PKR) *"), FieldSpec("status", "Status", listOf("Available", "Reserved", "Sold", "Rented")),
        FieldSpec("ownerName", "Owner name"), FieldSpec("ownerPhone", "Owner phone"), FieldSpec("description", "Description / notes")
    )
    "Clients" -> listOf(
        FieldSpec("name", "Full name *"), FieldSpec("role", "Client role", listOf("Buyer", "Seller", "Landlord", "Tenant", "Investor", "Other")),
        FieldSpec("phone", "Phone number *"), FieldSpec("alternatePhone", "Alternate phone"), FieldSpec("email", "Email"),
        FieldSpec("address", "Address"), FieldSpec("notes", "Notes")
    )
    "Deals" -> listOf(
        FieldSpec("title", "Deal title *"), FieldSpec("dealType", "Deal type", listOf("Sale", "Rental")),
        FieldSpec("property", "Property / reference"), FieldSpec("client", "Client / party"),
        FieldSpec("amount", "Deal amount (PKR) *"), FieldSpec("monthlyRent", "Monthly rent (PKR)"),
        FieldSpec("deposit", "Refundable deposit (PKR)"), FieldSpec("commission", "Agency commission (PKR)"),
        FieldSpec("startDate", "Start date"), FieldSpec("endDate", "End date"),
        FieldSpec("status", "Status", listOf("Lead", "Negotiation", "Reserved", "Completed", "Cancelled")),
        FieldSpec("notes", "Notes")
    )
    "Finance" -> listOf(
        FieldSpec("entryType", "Entry type", listOf("Income", "Expense", "Commission received", "Agent payout")),
        FieldSpec("category", "Category", listOf("Commission", "Salary", "Salary advance", "Office rent", "Utilities", "Internet/Phone", "Marketing", "Petrol", "Repairs", "Office supplies", "Other")),
        FieldSpec("title", "Description *"), FieldSpec("amount", "Total amount (PKR) *"),
        FieldSpec("paidAmount", "Paid amount (PKR)"), FieldSpec("dueDate", "Due date"),
        FieldSpec("paymentDate", "Payment date"), FieldSpec("paymentMethod", "Payment method", listOf("Cash", "Bank transfer", "JazzCash", "EasyPaisa", "Other")),
        FieldSpec("reference", "Reference / deal"), FieldSpec("notes", "Notes")
    )
    "Meetings" -> listOf(
        FieldSpec("subject", "Meeting / follow-up title *"), FieldSpec("person", "Client / person"),
        FieldSpec("phone", "Contact phone"), FieldSpec("meetingType", "Type", listOf("Property visit", "Client meeting", "Call", "Follow-up", "Other")),
        FieldSpec("date", "Date (YYYY-MM-DD) *"), FieldSpec("time", "Time"), FieldSpec("location", "Location"),
        FieldSpec("status", "Status", listOf("Planned", "Completed", "Cancelled", "Follow-up required")),
        FieldSpec("notes", "Notes")
    )
    else -> listOf(FieldSpec("name", "Document name *"), FieldSpec("fileType", "File type"),
        FieldSpec("filePath", "Local file path"), FieldSpec("relatedRecord", "Related property / deal"),
        FieldSpec("notes", "Notes"))
}

@Composable
private fun RecordDialog(module: String, initial: AppRecord?, onDismiss: () -> Unit, onSave: (JSONObject) -> Unit) {
    val specs = fieldsFor(module)
    val values = remember(initial?.id, module) {
        mutableStateMapOf<String, String>().apply { specs.forEach { spec -> this[spec.key] = initial?.data?.optString(spec.key).orEmpty().takeUnless { it == "null" } ?: "" } }
    }
    var error by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "Add ${module.removeSuffix("s")}" else "Edit record") },
        text = {
            LazyColumn(modifier = Modifier.heightIn(max = 520.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(specs, key = { it.key }) { spec ->
                    if (spec.options.isNotEmpty()) {
                        var expanded by remember(spec.key) { mutableStateOf(false) }
                        ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = !expanded }) {
                            OutlinedTextField(value = values[spec.key] ?: spec.options.first(), onValueChange = {},
                                readOnly = true, label = { Text(spec.label) }, modifier = Modifier.menuAnchor(type = ExposedDropdownMenuAnchorType.PrimaryNotEditable).fillMaxWidth())
                            ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                                spec.options.forEach { option ->
                                    DropdownMenuItem(text = { Text(option) }, onClick = { values[spec.key] = option; expanded = false })
                                }
                            }
                        }
                    } else {
                        OutlinedTextField(value = values[spec.key] ?: "", onValueChange = { values[spec.key] = it },
                            label = { Text(spec.label) }, modifier = Modifier.fillMaxWidth(),
                            minLines = if (spec.key in listOf("notes", "description", "address")) 2 else 1,
                            singleLine = spec.key !in listOf("notes", "description", "address"))
                    }
                }
                if (error.isNotBlank()) item { Text(error, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val required = specs.filter { it.label.endsWith("*") }
                val missing = required.firstOrNull { values[it.key].isNullOrBlank() }
                if (missing != null) error = "Please complete: ${missing.label.removeSuffix(" *")}"
                else onSave(JSONObject().apply { specs.forEach { put(it.key, values[it.key] ?: "") } })
            }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
