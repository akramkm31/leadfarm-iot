/*
 * ============================================================
 *  AJOUTER CE CODE À TON FIRMWARE EXISTANT
 *  Envoie les données capteurs vers l'API LeadFarm
 * ============================================================
 *  
 *  Ajouts nécessaires:
 *  1. Ajouter les #include en haut
 *  2. Configurer WiFi credentials
 *  3. Ajouter sendToAPI() dans la section ENVOI du loop()
 */

// ===== AJOUTER EN HAUT DU FICHIER =====
#include <WiFi.h>
#include <HTTPClient.h>

// ===== CONFIGURATION WIFI =====
const char* WIFI_SSID     = "TON_WIFI";        // ← Change ça
const char* WIFI_PASSWORD  = "TON_MOT_DE_PASSE"; // ← Change ça

// ===== CONFIGURATION API =====
const char* API_URL = "http://192.168.1.100:8000/api/readings"; // ← IP de ton serveur
const char* DEVICE_ID = "ESP32-001";

// ===== AJOUTER DANS setup() =====
void setupWiFi() {
    Serial.print("WiFi: Connexion a ");
    Serial.println(WIFI_SSID);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    
    int attempts = 0;
    while (WiFi.status() != WL_CONNECTED && attempts < 20) {
        delay(500);
        Serial.print(".");
        attempts++;
    }
    
    if (WiFi.status() == WL_CONNECTED) {
        Serial.println();
        Serial.print("WiFi: Connecte! IP = ");
        Serial.println(WiFi.localIP());
    } else {
        Serial.println();
        Serial.println("WiFi: ECHEC - continuera d'essayer en arriere-plan");
    }
}

// ===== FONCTION D'ENVOI (remplace la section ENVOI Serial) =====
void sendToAPI() {
    // Toujours afficher en Serial (debug)
    Serial.print("ENVOI @ ");
    Serial.println(gpsTimestampISO());
    
    // Si pas de WiFi, skip l'envoi HTTP
    if (WiFi.status() != WL_CONNECTED) {
        Serial.println("WiFi: Pas connecte, skip envoi API");
        // Tenter reconnexion
        WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
        return;
    }
    
    // Construire le JSON
    char json[512];
    snprintf(json, sizeof(json),
        "{"
        "\"device_id\":\"%s\","
        "\"flow1\":%.2f,"
        "\"flow2\":%.2f,"
        "\"vol1\":%.3f,"
        "\"vol2\":%.3f,"
        "\"lat\":%.6f,"
        "\"lon\":%.6f,"
        "\"speed\":%.2f,"
        "\"hdop\":%.1f,"
        "\"sats\":%d,"
        "\"area_m2\":%.1f,"
        "\"timestamp\":\"%s\""
        "}",
        DEVICE_ID,
        flow1_Lmin, flow2_Lmin,
        total1_L, total2_L,
        gps.location.isValid() ? gps.location.lat() : 0.0,
        gps.location.isValid() ? gps.location.lng() : 0.0,
        gps.speed.isValid() ? gps.speed.kmph() : 0.0,
        gps.hdop.isValid() ? gps.hdop.hdop() : 99.9,
        gps.satellites.isValid() ? (int)gps.satellites.value() : 0,
        polygonAreaM2(),
        gpsTimestampISO().c_str()
    );
    
    // Envoyer
    HTTPClient http;
    http.begin(API_URL);
    http.addHeader("Content-Type", "application/json");
    
    int httpCode = http.POST(json);
    
    if (httpCode == 200) {
        Serial.println("API: Envoi OK");
    } else {
        Serial.print("API: Erreur code=");
        Serial.println(httpCode);
    }
    
    http.end();
}

/*
 * ============================================================
 *  MODIFICATIONS DANS TON CODE EXISTANT:
 * ============================================================
 * 
 *  1. Dans setup(), ajouter AVANT le dernier bloc:
 *     setupWiFi();
 * 
 *  2. Remplacer la section "ENVOI PERIODIQUE" dans loop() par:
 * 
 *     if (now - lastSendMs >= SEND_INTERVAL_MS) {
 *         sendToAPI();
 *         lastSendMs = now;
 *     }
 * 
 *  C'est tout! Le reste du code ne change pas.
 * ============================================================
 */
