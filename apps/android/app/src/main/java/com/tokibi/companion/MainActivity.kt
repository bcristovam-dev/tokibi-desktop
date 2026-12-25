package com.tokibi.companion

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.net.Uri
import android.net.http.SslError
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

/**
 * Activity principal do aplicativo companheiro **Tokibi Hub Mobile** para Android (`12×6` paisagem OLED).
 *
 * Executa a interface web compartilhada `12×6` empacotada em `assets/mobile/` sob origem sintética segura
 * `https://tokibi.local/` e encapsula chamadas ao servidor Tokibi Desktop (`http://127.0.0.1` via USB ADB
 * ou `https://<LAN>:<porta>` via Wi-Fi) pelo cliente nativo `HttpURLConnection`/`HttpsURLConnection` com
 * pinning SHA-256 em tempo constante (`MessageDigest.isEqual`), eliminando bloqueios de CORS e Mixed Content.
 */
class MainActivity : Activity() {
    companion object {
        private const val PREFS_NAME = "tokibi_companion_prefs"
        private const val KEY_HOST_URL = "hostUrl"
        private const val KEY_TLS_FP = "tlsFingerprint"
        private const val KEY_BEARER_TOKEN = "bearerToken"
        private const val KEY_KEEP_ON = "keepScreenOn"
        private const val KEY_SYNC_BATTERY = "syncBattery"
        private const val DEFAULT_USB_HOST = "http://127.0.0.1:9475"
        private const val OFFLINE_ORIGIN = "https://tokibi.local"
        private const val EXTRA_HOST = "tokibi_host"
        private const val EXTRA_PAGE = "tokibi_page"
        private const val MAX_API_RESPONSE_BYTES = 1_048_576
        private const val POINTER_PATH = "/api/pointer"
        private const val LISTEN_PATH = "/api/listen"
        private const val REQUEST_MICROPHONE = 41
    }

    private lateinit var webView: WebView
    private val networkExecutor: ExecutorService = Executors.newCachedThreadPool()

    // Estado pedido por `Aparência & Tela` pela interface web.
    private var volumeKeysEnabled = false
    private var lightSensorWanted = false
    private var proximitySensorWanted = false
    private var activityResumed = false
    private var lastSentLux = -1f
    private var lastSentNear: Boolean? = null

    /** Fala em andamento, usada só na thread principal. */
    private var speech: SpeechRecognizer? = null
    /** Idioma e modo sem internet à espera da permissão do microfone. */
    private var pendingDictation: Pair<String, Boolean>? = null

    /** Som do PC em reprodução, usado só na thread principal. */
    private var pcSound: PcSound? = null

    /** Canal TLS reaproveitado pelo trackpad enquanto o certificado confirmado não muda. */
    @Volatile
    private var pointerChannel: PinnedChannel? = null

    /** Repassa luz ambiente e proximidade para a interface, somente quando mudam de forma relevante. */
    private val sensorListener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            val value = event.values.firstOrNull() ?: return
            if (event.sensor.type == Sensor.TYPE_LIGHT) {
                if (lastSentLux >= 0f && Math.abs(value - lastSentLux) <= maxOf(3f, lastSentLux * 0.2f)) return
                lastSentLux = value
                sendToWeb("window.__tokibiOnAmbient && window.__tokibiOnAmbient($value);")
            } else if (event.sensor.type == Sensor.TYPE_PROXIMITY) {
                val near = value < minOf(event.sensor.maximumRange, 5f)
                if (near == lastSentNear) return
                lastSentNear = near
                sendToWeb("window.__tokibiOnProximity && window.__tokibiOnProximity($near);")
            }
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    }

    /** Cria a janela OLED sem barra de sistema, configura o WebView restrito e abre a origem empacotada. */
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.decorView.setBackgroundColor(Color.BLACK)

        webView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            @Suppress("DEPRECATION")
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            addJavascriptInterface(TokibiBridge(), "TokibiAndroidBridge")
            webViewClient = TokibiSecureWebViewClient()
        }

        setContentView(webView)
        applyKeepScreenOn(readKeepScreenOnPref())
        applyImmersiveFullscreen()

        val (initialPage, initialPair) = applyLaunchIntent(intent)
        val qs = mutableListOf<String>()
        if (initialPage.isNotEmpty()) qs.add("page=${Uri.encode(initialPage)}")
        if (initialPair.isNotEmpty()) qs.add("pair=${Uri.encode(initialPair)}")
        val launchTarget = if (qs.isNotEmpty()) {
            "$OFFLINE_ORIGIN/index.html?${qs.joinToString("&")}"
        } else {
            "$OFFLINE_ORIGIN/index.html"
        }
        webView.loadUrl(launchTarget)
    }

    /** Reaplica foco/host/página quando o Desktop envia novo `am start` ou deep link QR `tokibi://pair`. */
    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
        val (updatedPage, updatedPair) = applyLaunchIntent(intent)
        val quotedPage = JSONObject.quote(updatedPage)
        val quotedPair = JSONObject.quote(updatedPair)
        webView.post {
            webView.evaluateJavascript(
                "window.__tokibiOnHostUpdated && window.__tokibiOnHostUpdated($quotedPage, $quotedPair);",
                null,
            )
        }
    }

    /** Mantém modo imersivo OLED sempre que a Activity recupera foco do usuário. */
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyImmersiveFullscreen()
        }
    }

    /** Religa os sensores pedidos quando a tela volta ao primeiro plano. */
    override fun onResume() {
        super.onResume()
        activityResumed = true
        refreshSensors()
    }

    /** Desliga os sensores em segundo plano para não gastar bateria. */
    override fun onPause() {
        activityResumed = false
        refreshSensors()
        // O microfone nunca fica aberto fora da tela.
        if (speech != null) {
            endDictation()
            sendDictation("error", code = "cancelled")
        }
        super.onPause()
    }

    /** Usa as teclas de volume para o áudio do PC somente quando a opção está ligada. */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val code = event.keyCode
        if (volumeKeysEnabled && (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN)) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                val direction = if (code == KeyEvent.KEYCODE_VOLUME_UP) 1 else -1
                sendToWeb("window.__tokibiOnVolumeKey && window.__tokibiOnVolumeKey($direction);")
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    /** Executa um script fechado na interface empacotada a partir da thread principal. */
    private fun sendToWeb(script: String) {
        webView.post { webView.evaluateJavascript(script, null) }
    }

    /** Registra ou remove os sensores de luz e proximidade conforme a configuração atual. */
    private fun refreshSensors() {
        val manager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return
        manager.unregisterListener(sensorListener)
        lastSentLux = -1f
        lastSentNear = null
        if (!activityResumed) return
        val wanted = listOf(Sensor.TYPE_LIGHT to lightSensorWanted, Sensor.TYPE_PROXIMITY to proximitySensorWanted)
        // Registra apenas os sensores pedidos e existentes no aparelho.
        for ((type, enabled) in wanted) {
            if (!enabled) continue
            val sensor = manager.getDefaultSensor(type) ?: continue
            manager.registerListener(sensorListener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        }
    }

    /** Aplica brilho (`-1` = sistema), orientação, teclas de volume e sensores enviados pela interface. */
    private fun applyScreenPolicy(policy: JSONObject) {
        val brightness = policy.optDouble("brightness", -1.0).toFloat()
        val attrs = window.attributes
        attrs.screenBrightness = if (brightness < 0f) {
            WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
        } else {
            brightness.coerceIn(0.01f, 1f)
        }
        window.attributes = attrs

        val orientation = when (policy.optString("orientation")) {
            "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            "auto" -> ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
            else -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
        if (requestedOrientation != orientation) requestedOrientation = orientation

        volumeKeysEnabled = policy.optBoolean("volumeKeys", false)
        val light = policy.optBoolean("lightSensor", false)
        val proximity = policy.optBoolean("proximitySensor", false)
        if (light != lightSensorWanted || proximity != proximitySensorWanted) {
            lightSensorWanted = light
            proximitySensorWanted = proximity
            refreshSensors()
        }
    }

    /** Começa a ouvir depois que a pessoa responde ao pedido de microfone. */
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQUEST_MICROPHONE) return
        val (language, offline) = pendingDictation ?: return
        pendingDictation = null
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            listen(language, offline)
        } else {
            sendDictation("error", code = "denied")
        }
    }

    /** Pede o microfone, se preciso, e ouve uma fala. Só o texto reconhecido chega à interface. */
    private fun beginDictation(language: String, offline: Boolean) {
        if (speech != null || pendingDictation != null) return
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            listen(language, offline)
        } else {
            pendingDictation = language to offline
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MICROPHONE)
        }
    }

    /**
     * Abre o reconhecimento de voz do aparelho.
     *
     * @param language Código como `pt-BR`; vazio usa o idioma do aparelho.
     * @param offline Exige o reconhecimento no próprio aparelho e nunca troca para o que usa a internet.
     */
    private fun listen(language: String, offline: Boolean) {
        val onDevice = offline && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(this)
        if (offline && !onDevice) return sendDictation("error", code = "offline_unavailable")
        if (!offline && !SpeechRecognizer.isRecognitionAvailable(this)) return sendDictation("error", code = "unavailable")
        try {
            val recognizer = if (onDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
            } else {
                SpeechRecognizer.createSpeechRecognizer(this)
            }
            speech = recognizer
            recognizer.setRecognitionListener(speechListener)
            recognizer.startListening(
                Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    if (language.isNotEmpty()) putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                },
            )
        } catch (_: Exception) {
            endDictation()
            sendDictation("error", code = "unavailable")
        }
    }

    /** Fecha o reconhecimento e libera o microfone. */
    private fun endDictation() {
        speech?.destroy()
        speech = null
    }

    /** Repassa a situação do ditado para a interface. */
    private fun sendDictation(state: String, text: String = "", code: String = "") {
        val event = JSONObject().put("state", state).put("text", text).put("code", code)
        sendToWeb("window.__tokibiOnDictation && window.__tokibiOnDictation($event);")
    }

    /** Eventos do serviço de voz do aparelho. */
    private val speechListener = object : RecognitionListener {
        private fun bestText(results: Bundle?): String =
            results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()

        override fun onReadyForSpeech(params: Bundle?) = sendDictation("listening")

        override fun onPartialResults(partialResults: Bundle?) = sendDictation("partial", bestText(partialResults))

        override fun onResults(results: Bundle?) {
            endDictation()
            sendDictation("final", bestText(results), "no_match")
        }

        override fun onError(error: Int) {
            endDictation()
            val code = when (error) {
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "no_match"
                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network"
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "denied"
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
                // ERROR_LANGUAGE_NOT_SUPPORTED e ERROR_LANGUAGE_UNAVAILABLE, presentes a partir do Android 12.
                12, 13 -> "language"
                else -> "failed"
            }
            sendDictation("error", code = code)
        }

        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = Unit
        override fun onEvent(eventType: Int, params: Bundle?) = Unit
    }

    /** Fora da tela, o Android pode encerrar o aplicativo a qualquer momento, então o som para antes. */
    override fun onStop() {
        endPcSound()?.let { sendListen("stopped") }
        super.onStop()
    }

    /** Libera recursos do WebView e pool de threads de rede limpos no encerramento da tela. */
    override fun onDestroy() {
        endDictation()
        endPcSound()
        networkExecutor.shutdownNow()
        webView.stopLoading()
        webView.destroy()
        super.onDestroy()
    }

    /** Oculta barras de status e navegação em paisagem preservando borda útil do visor OLED. */
    private fun applyImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { ctrl ->
                ctrl.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                ctrl.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                )
        }
    }

    /** Controla a flag `FLAG_KEEP_SCREEN_ON` evitando que a tela apague em uso contínuo na mesa. */
    private fun applyKeepScreenOn(enabled: Boolean) {
        if (enabled) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    /** Lê URL configurada previamente validando esquema seguro (`http` somente loopback ou `https`). */
    private fun readConfiguredHostUrl(): String {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_HOST_URL, DEFAULT_USB_HOST).orEmpty()
        return sanitizeBaseOrLaunchUrl(raw) ?: DEFAULT_USB_HOST
    }

    /** Lê preferência de tela sempre acesa armazenada no aplicativo. */
    private fun readKeepScreenOnPref(): Boolean {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_KEEP_ON, true)
    }

    /** Persiste apenas esquema + host + porta de uma URL ADB validada recebida por Intent. */
    private fun saveHostFromUrl(urlStr: String) {
        val uri = Uri.parse(urlStr)
        val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return
        val host = uri.host ?: return
        val port = uri.port
        val base = if (port > 0) "$scheme://$host:$port" else "$scheme://$host"
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_HOST_URL, base).apply()
    }

    /** Processa dados seguros de Intent (`tokibi://pair`, `tokibi://companion`, `http://127.0.0.1` e extras). */
    private fun applyLaunchIntent(intent: Intent?): Pair<String, String> {
        if (intent == null) return Pair("", "")
        val extraHost = sanitizeBaseOrLaunchUrl(intent.getStringExtra(EXTRA_HOST).orEmpty())
        if (extraHost != null) {
            saveHostFromUrl(extraHost)
        }
        val extraPage = intent.getStringExtra(EXTRA_PAGE).orEmpty()
            .filter { it.isLetterOrDigit() || it == '-' || it == '_' }
            .take(48)

        var resolvedPage = extraPage
        var resolvedPair = ""
        val data = intent.data
        if (data != null) {
            val scheme = data.scheme?.lowercase(Locale.ROOT).orEmpty()
            val host = data.host?.lowercase(Locale.ROOT).orEmpty()
            if (scheme == "http" && (host == "127.0.0.1" || host == "localhost")) {
                val valid = sanitizeBaseOrLaunchUrl(data.toString())
                if (valid != null) saveHostFromUrl(valid)
            } else if (scheme == "tokibi" && host == "pair") {
                val qrHost = sanitizeBaseOrLaunchUrl(data.getQueryParameter("host").orEmpty())
                if (qrHost != null) saveHostFromUrl(qrHost)
                val qrFpHex = normalizeFingerprint(data.getQueryParameter("fp").orEmpty())
                val qrFpBytes = hexToBytes(qrFpHex)
                if (qrFpBytes != null) {
                    val formattedFp = formatSha256Colon(qrFpBytes)
                    getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putString(KEY_TLS_FP, formattedFp)
                        .commit()
                }
            } else if (scheme == "https") {
                val base = "${scheme}://${data.authority}"
                val valid = sanitizeBaseOrLaunchUrl(base)
                if (valid != null) saveHostFromUrl(valid)
            }

            val uriPage = data.getQueryParameter("page").orEmpty()
                .filter { it.isLetterOrDigit() || it == '-' || it == '_' }
                .take(48)
            if (uriPage.isNotEmpty()) resolvedPage = uriPage

            resolvedPair = data.getQueryParameter("pair").orEmpty()
                .filter { it.isLetterOrDigit() || it == '_' || it == '-' }
                .take(96)
        }
        return Pair(resolvedPage, resolvedPair)
    }

    /** Normaliza e valida URLs permitidas dentro da allowlist rígida do Companion (`127.0.0.1` ou HTTPS). */
    private fun sanitizeBaseOrLaunchUrl(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty() || trimmed.length > 260) return null
        val uri = try {
            Uri.parse(trimmed)
        } catch (_: Exception) {
            return null
        }
        val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return null
        val host = uri.host?.lowercase(Locale.ROOT) ?: return null
        val port = uri.port
        if (port != -1 && (port < 1024 || port > 65535)) return null
        val isLoopback = host == "127.0.0.1" || host == "localhost"
        if (scheme == "http" && !isLoopback) return null
        if (scheme != "http" && scheme != "https") return null
        return trimmed
    }

    /** Garante que apenas rotas oficiais da API Hub possam ser chamadas via ponte nativa Kotlin. */
    private fun isAllowedApiPath(rawPath: String): Boolean {
        val path = rawPath.substringBefore('?')
        return path == "/api" ||
            path == "/api/health" ||
            path == "/api/state" ||
            path == "/api/stream" ||
            path == "/api/values" ||
            path == "/api/pair" ||
            path.startsWith("/api/image/") ||
            path == "/api/push" ||
            path.startsWith("/api/push/") ||
            path == "/api/notify" ||
            path.startsWith("/api/goto/") ||
            path.startsWith("/api/shortcut/") ||
            path.startsWith("/api/media/") ||
            path == "/api/volume" ||
            path == "/api/audio" ||
            path == "/api/display/brightness" ||
            path == "/api/power/plan" ||
            path == "/api/deck" ||
            path == POINTER_PATH ||
            path == "/api/panel/widget" ||
            path == "/api/companion/interact" ||
            path == "/api/rules/pause" ||
            path == "/api/touch" ||
            path == "/api/hold" ||
            path == "/api/weather/refresh" ||
            path == "/api/weather/search" ||
            path == "/api/weather/select" ||
            path == "/api/ai/refresh" ||
            path == "/api/refresh" ||
            path == "/api/reload"
    }

    /** Confere se a URL pertence à origem offline embutida ou ao host PC configurado pelo usuário. */
    private fun isAllowedNavigationUri(uri: Uri?): Boolean {
        if (uri == null) return false
        val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return false
        val host = uri.host?.lowercase(Locale.ROOT) ?: return false
        if (scheme == "https" && host == "tokibi.local") return true
        if (scheme == "http" && (host == "127.0.0.1" || host == "localhost")) return true
        val configuredUri = Uri.parse(readConfiguredHostUrl())
        val cfgScheme = configuredUri.scheme?.lowercase(Locale.ROOT)
        val cfgHost = configuredUri.host?.lowercase(Locale.ROOT)
        val cfgPort = configuredUri.port
        return scheme == cfgScheme && host == cfgHost && uri.port == cfgPort
    }

    /** Executa requisição HTTP/HTTPS fechada para o Tokibi Desktop com pinning SHA-256 TLS em tempo constante. */
    private fun executePinnedHostRequest(
        method: String,
        urlStr: String,
        body: String,
    ): JSONObject {
        val safeMethod = method.trim().uppercase(Locale.ROOT)
        if (safeMethod !in setOf("GET", "POST", "PUT", "DELETE")) {
            return JSONObject().put("ok", false).put("status", 405).put("errorCode", "method_not_allowed")
        }
        val cleanUrl = sanitizeBaseOrLaunchUrl(urlStr)
            ?: return JSONObject().put("ok", false).put("status", 0).put("errorCode", "invalid_host_url")
        val uri = Uri.parse(cleanUrl)
        val path = uri.path.orEmpty()
        if (!isAllowedApiPath(path)) {
            return JSONObject().put("ok", false).put("status", 403).put("errorCode", "forbidden_api_route")
        }

        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val bearerToken = prefs.getString(KEY_BEARER_TOKEN, "").orEmpty().trim()
        val expectedPin = normalizeFingerprint(prefs.getString(KEY_TLS_FP, "").orEmpty())
        val isHttps = uri.scheme.equals("https", ignoreCase = true)
        val targetHost = uri.host.orEmpty()
        val observedFingerprint = arrayOf("")
        val pinMismatchKind = arrayOf("")

        // O trackpad envia dezenas de pedidos por segundo e reaproveita a conexão; os demais abrem uma nova.
        val reuse = path == POINTER_PATH
        var conn: HttpURLConnection? = null
        var keepOpen = false
        return try {
            val connection = URL(cleanUrl).openConnection() as HttpURLConnection
            conn = connection
            connection.connectTimeout = 2_500
            connection.readTimeout = if (uri.query.orEmpty().contains("sinceRev=")) 8_000 else 4_000
            connection.useCaches = false
            connection.instanceFollowRedirects = false
            connection.requestMethod = safeMethod
            val isLoopbackHost = targetHost.equals("127.0.0.1", ignoreCase = true) ||
                targetHost.equals("localhost", ignoreCase = true)
            // Túnel USB loopback (`http://127.0.0.1`) autentica pela conexão física sem exigir nem enviar Bearer antigo.
            if (bearerToken.isNotEmpty() && isHttps && !isLoopbackHost) {
                connection.setRequestProperty("Authorization", "Bearer $bearerToken")
            }

            if (connection is HttpsURLConnection && isHttps && reuse) {
                val channel = pinnedChannel(targetHost, expectedPin)
                connection.sslSocketFactory = channel.factory
                connection.hostnameVerifier = channel.verifier
            } else if (connection is HttpsURLConnection && isHttps) {
                val expectedBytes = hexToBytes(expectedPin)
                val trustManagers = arrayOf<TrustManager>(object : X509TrustManager {
                    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) {}
                    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
                    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) {
                        val leaf = chain?.firstOrNull()
                            ?: throw CertificateException("tls_empty_chain")
                        val actualBytes = MessageDigest.getInstance("SHA-256").digest(leaf.encoded)
                        observedFingerprint[0] = formatSha256Colon(actualBytes)
                        if (expectedPin.isEmpty()) {
                            pinMismatchKind[0] = "tls_untrusted_prompt"
                            throw CertificateException("tls_untrusted_prompt")
                        }
                        if (expectedBytes == null || !MessageDigest.isEqual(actualBytes, expectedBytes)) {
                            pinMismatchKind[0] = "tls_pin_mismatch"
                            throw CertificateException("tls_pin_mismatch")
                        }
                    }
                })
                val sslCtx = SSLContext.getInstance("TLS")
                sslCtx.init(null, trustManagers, SecureRandom())
                connection.sslSocketFactory = sslCtx.socketFactory
                connection.hostnameVerifier = HostnameVerifier { hostname, _ ->
                    // Host aceito somente após o TrustManager validar o pinning SHA-256 do certificado.
                    hostname.equals(targetHost, ignoreCase = true) && pinMismatchKind[0].isEmpty()
                }
            }

            if (safeMethod == "POST" || safeMethod == "PUT") {
                val payloadBytes = body.toByteArray(StandardCharsets.UTF_8)
                connection.doOutput = true
                if (payloadBytes.isNotEmpty()) {
                    connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                }
                connection.setFixedLengthStreamingMode(payloadBytes.size)
                connection.outputStream.use { os ->
                    if (payloadBytes.isNotEmpty()) {
                        os.write(payloadBytes)
                    }
                    os.flush()
                }
            }

            val status = connection.responseCode
            val stream = if (status in 200..399) connection.inputStream else (connection.errorStream ?: connection.inputStream)
            val bodyBytes = stream?.use { input ->
                val raw = input.readBytes()
                if (raw.size > MAX_API_RESPONSE_BYTES) raw.copyOf(MAX_API_RESPONSE_BYTES) else raw
            } ?: ByteArray(0)
            val bodyText = String(bodyBytes, StandardCharsets.UTF_8)
            keepOpen = reuse && status in 200..299
            JSONObject().apply {
                put("ok", status in 200..299)
                put("status", status)
                put("bodyText", bodyText)
            }
        } catch (ex: Exception) {
            val isLoopback = targetHost == "127.0.0.1" || targetHost == "localhost"
            val errCode = when {
                pinMismatchKind[0].isNotEmpty() -> pinMismatchKind[0]
                ex is ConnectException -> if (isLoopback) "usb_no_tunnel" else "network_unreachable"
                ex is SocketTimeoutException -> "network_timeout"
                ex is SSLHandshakeException || ex is SSLException -> {
                    if (observedFingerprint[0].isNotEmpty()) {
                        if (expectedPin.isEmpty()) "tls_untrusted_prompt" else "tls_pin_mismatch"
                    } else {
                        "tls_handshake_failed"
                    }
                }
                else -> "network_unreachable"
            }
            JSONObject().apply {
                put("ok", false)
                put("status", 0)
                put("errorCode", errCode)
                if (observedFingerprint[0].isNotEmpty()) {
                    put("peerFingerprint", observedFingerprint[0])
                }
            }
        } finally {
            if (!keepOpen) conn?.disconnect()
        }
    }

    /** Para o som do PC. Devolve o que estava tocando, se havia algo. */
    private fun endPcSound(): PcSound? = pcSound?.also {
        pcSound = null
        it.end()
    }

    /** Avisa a interface sobre a escuta do PC. */
    private fun sendListen(state: String, code: String = "") {
        val event = JSONObject().put("state", state).put("code", code)
        sendToWeb("window.__tokibiOnListen && window.__tokibiOnListen($event);")
    }

    /**
     * Recebe o som do PC e toca neste aparelho até [end], ou até a conexão cair.
     *
     * @property widget cartão que autoriza a escuta no PC.
     */
    private inner class PcSound(private val widget: String) : Thread("tokibi-pc-sound") {
        @Volatile
        private var running = true

        @Volatile
        private var connection: HttpURLConnection? = null

        fun end() {
            running = false
            // Fechar a conexão pode tocar na rede, o que a thread principal não permite.
            connection?.let { open -> Thread { open.disconnect() }.start() }
        }

        override fun run() {
            val code = try {
                play()
            } catch (_: Exception) {
                "listen_failed"
            } finally {
                connection?.disconnect()
            }
            if (!running) return
            runOnUiThread {
                // Outra escuta pode ter começado enquanto esta caía.
                if (pcSound === this) {
                    pcSound = null
                    sendListen("error", code)
                }
            }
        }

        /** Toca o som recebido. Devolve o motivo do fim. */
        private fun play(): String {
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val base = readConfiguredHostUrl().trimEnd('/')
            val address = sanitizeBaseOrLaunchUrl("$base$LISTEN_PATH?widget=${Uri.encode(widget)}") ?: return "listen_failed"
            val host = Uri.parse(address).host.orEmpty()
            val opened = URL(address).openConnection() as HttpURLConnection
            connection = opened
            opened.connectTimeout = 2_500
            // O PC envia um trecho por segundo mesmo sem som.
            opened.readTimeout = 5_000
            opened.useCaches = false
            opened.instanceFollowRedirects = false
            if (opened is HttpsURLConnection) {
                val channel = pinnedChannel(host, normalizeFingerprint(prefs.getString(KEY_TLS_FP, "").orEmpty()))
                opened.sslSocketFactory = channel.factory
                opened.hostnameVerifier = channel.verifier
                val token = prefs.getString(KEY_BEARER_TOKEN, "").orEmpty().trim()
                if (token.isNotEmpty()) opened.setRequestProperty("Authorization", "Bearer $token")
            }
            if (opened.responseCode != 200) {
                val body = opened.errorStream?.use { String(it.readBytes(), StandardCharsets.UTF_8) }.orEmpty()
                return runCatching { JSONObject(body).optString("error") }.getOrDefault("").ifEmpty { "listen_failed" }
            }
            val kind = opened.contentType.orEmpty()
            val rate = Regex("rate=(\\d+)").find(kind)?.groupValues?.get(1)?.toIntOrNull()?.coerceIn(8_000, 48_000) ?: 48_000
            val stereo = !kind.contains("channels=1")
            val frame = if (stereo) 4 else 2
            val track = openTrack(rate, stereo, frame)
            try {
                track.play()
                runOnUiThread { if (pcSound === this) sendListen("playing") }
                val buffer = ByteArray(rate / 50 * frame)
                // Mais de 400 ms à espera significa atraso: um trecho é descartado para o som acompanhar o PC.
                val late = rate * frame * 2 / 5
                opened.inputStream.use { input ->
                    while (running) {
                        // Só trechos inteiros mantêm os canais no lugar.
                        var filled = 0
                        while (filled < buffer.size) {
                            val size = input.read(buffer, filled, buffer.size - filled)
                            if (size < 0) return "listen_ended"
                            filled += size
                        }
                        if (input.available() < late) track.write(buffer, 0, filled)
                    }
                }
                return ""
            } finally {
                track.release()
            }
        }

        private fun openTrack(rate: Int, stereo: Boolean, frame: Int): AudioTrack {
            val mask = if (stereo) AudioFormat.CHANNEL_OUT_STEREO else AudioFormat.CHANNEL_OUT_MONO
            val smallest = AudioTrack.getMinBufferSize(rate, mask, AudioFormat.ENCODING_PCM_16BIT)
            return AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build(),
                )
                .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setChannelMask(mask).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                // 150 ms cobrem as variações do Wi-Fi.
                .setBufferSizeInBytes(maxOf(smallest, rate * frame * 3 / 20))
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build()
        }
    }

    /** Fábrica TLS presa ao certificado confirmado. O Android só reaproveita conexões feitas pela mesma fábrica. */
    private class PinnedChannel(
        val host: String,
        val pin: String,
        val factory: SSLSocketFactory,
        val verifier: HostnameVerifier,
    )

    /**
     * Devolve o canal do trackpad e cria outro quando o PC ou o certificado confirmado muda.
     *
     * O aperto de mão falha se o certificado apresentado não tiver exatamente o SHA-256 `pin`.
     */
    private fun pinnedChannel(host: String, pin: String): PinnedChannel {
        pointerChannel?.let { if (it.host == host && it.pin == pin) return it }
        val expected = hexToBytes(pin)
        val trust = object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) {
                throw CertificateException("tls_client_unsupported")
            }
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
            override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) {
                val leaf = chain?.firstOrNull() ?: throw CertificateException("tls_empty_chain")
                val actual = MessageDigest.getInstance("SHA-256").digest(leaf.encoded)
                if (expected == null || !MessageDigest.isEqual(actual, expected)) {
                    throw CertificateException("tls_pin_mismatch")
                }
            }
        }
        val context = SSLContext.getInstance("TLS")
        context.init(null, arrayOf<TrustManager>(trust), SecureRandom())
        val verifier = HostnameVerifier { name, _ -> name.equals(host, ignoreCase = true) }
        return PinnedChannel(host, pin, context.socketFactory, verifier).also { pointerChannel = it }
    }

    /** Client seguro do WebView: serve bundle offline `assets/mobile/` sob `https://tokibi.local/`. */
    private inner class TokibiSecureWebViewClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
            return !isAllowedNavigationUri(request?.url)
        }

        override fun shouldInterceptRequest(
            view: WebView?,
            request: WebResourceRequest?,
        ): WebResourceResponse? {
            val uri = request?.url ?: return null
            if (!uri.scheme.equals("https", ignoreCase = true) || !uri.host.equals("tokibi.local", ignoreCase = true)) {
                return null
            }
            var relPath = (uri.path ?: "/index.html").trimStart('/')
            if (relPath.isEmpty()) relPath = "index.html"
            if (relPath.contains("..") || relPath.contains('\\')) {
                return WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
            return try {
                val stream = assets.open("mobile/$relPath")
                val mime = when {
                    relPath.endsWith(".html") -> "text/html"
                    relPath.endsWith(".css") -> "text/css"
                    relPath.endsWith(".js") -> "application/javascript"
                    relPath.endsWith(".webmanifest") -> "application/manifest+json"
                    relPath.endsWith(".png") -> "image/png"
                    else -> "application/octet-stream"
                }
                WebResourceResponse(mime, "utf-8", stream)
            } catch (_: Exception) {
                WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
        }

        @SuppressLint("WebViewClientOnReceivedSslError")
        override fun onReceivedSslError(
            view: WebView?,
            handler: SslErrorHandler?,
            error: SslError?,
        ) {
            if (handler == null || error == null) return
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val expectedPin = normalizeFingerprint(prefs.getString(KEY_TLS_FP, "").orEmpty())
            val cert = error.certificate?.x509Certificate
            if (expectedPin.isEmpty() || cert == null) {
                handler.cancel()
                view?.post { view.loadUrl("$OFFLINE_ORIGIN/index.html?ssl=untrusted") }
                return
            }
            val actualBytes = MessageDigest.getInstance("SHA-256").digest(cert.encoded)
            val expectedBytes = hexToBytes(expectedPin)
            if (expectedBytes != null && MessageDigest.isEqual(actualBytes, expectedBytes)) {
                handler.proceed()
            } else {
                handler.cancel()
                view?.post { view.loadUrl("$OFFLINE_ORIGIN/index.html?ssl=pin_mismatch") }
            }
        }

        override fun onReceivedError(
            view: WebView?,
            request: WebResourceRequest?,
            error: WebResourceError?,
        ) {
            if (request?.isForMainFrame == true && view != null) {
                val urlNow = request.url?.toString().orEmpty()
                if (!urlNow.startsWith(OFFLINE_ORIGIN)) {
                    view.post { view.loadUrl("$OFFLINE_ORIGIN/index.html?offline=1") }
                }
            }
        }
    }

    /** Ponte JavaScript exposta dentro da origem segura do Companion Mobile. */
    private inner class TokibiBridge {
        @JavascriptInterface
        fun isNativeApp(): String = "true"

        @JavascriptInterface
        fun getConfigJson(): String {
            val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return JSONObject().apply {
                put(KEY_HOST_URL, readConfiguredHostUrl())
                put(KEY_TLS_FP, prefs.getString(KEY_TLS_FP, ""))
                put(KEY_BEARER_TOKEN, prefs.getString(KEY_BEARER_TOKEN, ""))
                put(KEY_KEEP_ON, prefs.getBoolean(KEY_KEEP_ON, true))
                put(KEY_SYNC_BATTERY, prefs.getBoolean(KEY_SYNC_BATTERY, true))
            }.toString()
        }

        @JavascriptInterface
        fun saveConfigJson(configJson: String): Boolean {
            return try {
                val obj = JSONObject(configJson)
                val safeHost = sanitizeBaseOrLaunchUrl(obj.optString(KEY_HOST_URL, DEFAULT_USB_HOST)) ?: return false
                val safeFp = obj.optString(KEY_TLS_FP, "").trim().take(128)
                val safeTok = obj.optString(KEY_BEARER_TOKEN, "").trim().take(256)
                val keepOn = obj.optBoolean(KEY_KEEP_ON, true)
                val syncBat = obj.optBoolean(KEY_SYNC_BATTERY, true)

                val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                prefs.edit()
                    .putString(KEY_HOST_URL, safeHost)
                    .putString(KEY_TLS_FP, safeFp)
                    .putString(KEY_BEARER_TOKEN, safeTok)
                    .putBoolean(KEY_KEEP_ON, keepOn)
                    .putBoolean(KEY_SYNC_BATTERY, syncBat)
                    .commit()
                runOnUiThread { applyKeepScreenOn(keepOn) }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun nativeRequestAsync(reqId: String, method: String, urlStr: String, body: String) {
            val safeReqId = reqId.filter { it.isLetterOrDigit() || it == '_' || it == '-' }.take(48)
            if (safeReqId.isEmpty()) return
            networkExecutor.execute {
                val result = executePinnedHostRequest(method, urlStr, body)
                val quotedId = JSONObject.quote(safeReqId)
                val quotedJson = JSONObject.quote(result.toString())
                webView.post {
                    webView.evaluateJavascript(
                        "window.__tokibiOnNativeHttp && window.__tokibiOnNativeHttp($quotedId, $quotedJson);",
                        null,
                    )
                }
            }
        }

        @JavascriptInterface
        fun getPhoneBatteryJson(): String {
            val intentStatus = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val level = intentStatus?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = intentStatus?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
            val status = intentStatus?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            val present = level >= 0 && scale > 0
            val pct = if (present) ((level * 100f) / scale).toInt().coerceIn(0, 100) else 100
            val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
            return JSONObject().apply {
                put("present", present)
                put("percent", pct)
                put("charging", charging)
                // O Android informa a temperatura em décimos de grau; zero indica ausência.
                val tenths = intentStatus?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) ?: 0
                if (tenths > 0) put("temperatureC", tenths / 10.0)
            }.toString()
        }

        @JavascriptInterface
        fun vibrateShort() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                mgr?.defaultVibrator?.vibrate(VibrationEffect.createOneShot(14, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                val vib = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vib?.vibrate(VibrationEffect.createOneShot(14, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    @Suppress("DEPRECATION")
                    vib?.vibrate(14)
                }
            }
        }

        @JavascriptInterface
        @Suppress("DEPRECATION")
        fun vibrateFor(milliseconds: Int) {
            val time = milliseconds.coerceIn(1, 60).toLong()
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            // O app exige o Android 8, que já tem este efeito.
            vibrator?.vibrate(VibrationEffect.createOneShot(time, VibrationEffect.DEFAULT_AMPLITUDE))
        }

        @JavascriptInterface
        fun startDictation(language: String, offline: Boolean) {
            val safeLanguage = language.filter { it.isLetterOrDigit() || it == '-' }.take(20)
            runOnUiThread { beginDictation(safeLanguage, offline) }
        }

        @JavascriptInterface
        fun startListen(widgetId: String) {
            val widget = widgetId.take(120)
            runOnUiThread {
                endPcSound()
                pcSound = PcSound(widget).also { it.start() }
            }
        }

        /** Para o som do PC. */
        @JavascriptInterface
        fun stopListen() {
            runOnUiThread { endPcSound() }
        }

        /** Encerra a fala e pede o resultado. */
        @JavascriptInterface
        fun stopDictation() {
            runOnUiThread { speech?.stopListening() }
        }

        @JavascriptInterface
        fun setKeepScreenOn(enabled: Boolean) {
            runOnUiThread { applyKeepScreenOn(enabled) }
        }

        @JavascriptInterface
        fun applyDevicePolicy(policyJson: String) {
            val policy = try {
                JSONObject(policyJson)
            } catch (_: Exception) {
                return
            }
            runOnUiThread { applyScreenPolicy(policy) }
        }

        @JavascriptInterface
        fun navigateToConfiguredHost() {
            // Interface roda permanentemente sob https://tokibi.local/ usando nativeRequestAsync.
        }
    }

    /** Formata bytes SHA-256 em hex maiúsculo separado por `:` para exibição amigável na UI. */
    private fun formatSha256Colon(bytes: ByteArray): String =
        bytes.joinToString(":") { b -> String.format(Locale.ROOT, "%02X", b.toInt() and 0xFF) }

    /** Remove dois-pontos e espaços convertendo fingerprint SHA-256 hex para minúsculas uniformes. */
    private fun normalizeFingerprint(raw: String): String =
        raw.filter { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }.lowercase(Locale.ROOT)

    /** Decodifica exatamente 64 caracteres hexadecimais de SHA-256 em 32 bytes ou retorna `null`. */
    private fun hexToBytes(hex: String): ByteArray? {
        if (hex.length != 64) return null
        val out = ByteArray(32)
        // Converte cada par hexadecimal em octeto validando dígitos para comparação segura em tempo constante.
        for (i in 0 until 32) {
            val byteVal = hex.substring(i * 2, i * 2 + 2).toIntOrNull(16) ?: return null
            out[i] = byteVal.toByte()
        }
        return out
    }
}
