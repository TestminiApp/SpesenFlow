# SpesenFlow 0.6 – lokale Geschäftsführer-Edition

Diese Version benötigt kein Supabase. Die frühere SQL-Migration ist nur ein Entwurf für einen späteren Ausbau und wird nicht verwendet.

## Start
Ordner local über einen stabilen HTTPS-Ursprung ausliefern. Auf iPhone in Safari öffnen und zum Home-Bildschirm hinzufügen. Private GitHub-Repositories benötigen für GitHub Pages einen geeigneten Tarif; alternativ separates HTTPS-Hosting. Keine Daten oder Backups in GitHub hochladen.

## Daten
IndexedDB speichert Profil und Originalbilder lokal, nicht zusätzlich anwendungsseitig verschlüsselt. Backup-Export nutzt AES-GCM mit PBKDF2. Browserdaten können verloren gehen. Gleichbleibenden Ursprung bei Updates beibehalten. Backup-Passwort sicher aufbewahren.

## Vor echten Belegen testen
- Fotoaufnahme, Speicherung, Neustart, Offlinebetrieb und Update ohne Datenverlust auf iPhone.
- Verschlüsseltes Backup exportieren und auf einem separaten Testgerät wiederherstellen.
- Monatsabschluss, Sperre und Profil-Snapshot prüfen.
- Druckansicht als PDF speichern und Originalbilder kontrollieren; manuell über Mail teilen.
- OCR, direkter PDF-Export, Mailübergabe und automatisiertes Deployment sind noch offen.
- Keine Produktivfreigabe ohne Tests. Keine externe Datenbank erforderlich.
