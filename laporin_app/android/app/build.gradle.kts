import java.io.File
import java.util.Properties
import org.gradle.api.Action
import org.gradle.api.GradleException
import org.gradle.api.execution.TaskExecutionGraph

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
var releaseSigningError: String? = null
var releaseStoreFile: File? = null

if (keystorePropertiesFile.exists()) {
    try {
        keystorePropertiesFile.inputStream().use { keystoreProperties.load(it) }
    } catch (ignored: Exception) {
        releaseSigningError = "Rilis Android diblokir: android/key.properties tidak dapat dibaca."
    }
} else {
    releaseSigningError = "Rilis Android diblokir: android/key.properties tidak ditemukan. Isi storeFile, storePassword, keyAlias, dan keyPassword."
}

if (releaseSigningError == null) {
    val requiredKeys = listOf("storeFile", "storePassword", "keyAlias", "keyPassword")
    val missingKeys = requiredKeys.filter { keystoreProperties.getProperty(it).isNullOrBlank() }
    if (missingKeys.isNotEmpty()) {
        releaseSigningError = "Rilis Android diblokir: android/key.properties belum mengisi ${missingKeys.joinToString(", ")}."
    } else {
        val candidate = file(keystoreProperties.getProperty("storeFile").trim())
        if (!candidate.exists()) {
            releaseSigningError = "Rilis Android diblokir: berkas keystore yang ditunjuk storeFile tidak ditemukan."
        } else {
            releaseStoreFile = candidate
        }
    }
}

android {
    namespace = "com.example.laporin"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_11.toString()
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.example.laporin"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    val configuredStoreFile = releaseStoreFile
    signingConfigs {
        if (releaseSigningError == null && configuredStoreFile != null) {
            create("release") {
                keyAlias = keystoreProperties.getProperty("keyAlias").trim()
                keyPassword = keystoreProperties.getProperty("keyPassword").trim()
                storeFile = configuredStoreFile
                storePassword = keystoreProperties.getProperty("storePassword").trim()
            }
        }
    }

    buildTypes {
        release {
            if (releaseSigningError == null && configuredStoreFile != null) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }
}

flutter {
    source = "../.."
}

gradle.taskGraph.whenReady(Action<TaskExecutionGraph> { graph ->
    val signingError = releaseSigningError
    if (signingError != null &&
        graph.allTasks.any { it.name.contains("Release", ignoreCase = true) }) {
        throw GradleException(signingError)
    }
})
