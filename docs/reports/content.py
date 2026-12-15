# Report text for Simon: English and German. Plain words, no hyphens or dashes anywhere
# (build.py refuses to render if one slips in).

EN = {
    "lang": "en",
    "prepared": "Prepared for XportACar",
    "band_right": ["Testing report", "December 2026"],
    "title": "XportACar: December audit and app testing",
    "subtitle": "Report for Simon  ·  15 December 2026",
    "intro": (
        "Simon, here is where XportACar stands after this month's work. We went through the "
        "whole platform in two steps: first a full audit of the website, both apps and the "
        "systems behind them, then we used both apps for real, the way your buyers and "
        "inspectors will. Everything we found is fixed and live, including the small items that "
        "were still open after testing. What is left is one check on a real iPhone, at the end "
        "with what happens next."
    ),
    "h_checked": "What we checked",
    "checked": (
        "Every screen of the buyer app, the inspector app and the admin website. On small and "
        "large phones, in English, German, French and Arabic, with large text and dark mode. "
        "We filled in every form with the keyboard, took and uploaded photos, and tested slow "
        "and lost internet. We signed in and out, reset passwords, registered buyers and "
        "inspectors, and took orders all the way through invoice, payment and delivery."
    ),
    "h_numbers": "The numbers",
    "num_cards": [("128", "things found"), ("128", "fixed"), ("10", "test rounds")],
    "num_table_head": ["", "Found", "Fixed", "Still open"],
    "num_table": [
        ["December audit", "35", "35", "0"],
        ["App testing", "93", "93", "0"],
    ],
    "num_note": (
        "The last test round found nothing new, and the small items that were still open "
        "after testing are now fixed too."
    ),
    "h_fixed": "What we found and fixed",
    "groups": [
        ("Payments and invoices", None, [
            "Invoices and invoice PDFs always show what we actually charge; the amounts can no longer be altered.",
            "“Verify payment received” in the admin website now really marks the invoice as paid.",
            "The prices on the car page and the order page match the invoice to the cent, 2.9% fee included.",
            "Delivery prices no longer depend on how a city is spelled, and the chosen port is saved on the order.",
            "Paying is checked against the order the buyer sees, even if they changed it on another device.",
        ]),
        ("Privacy and security", "All caught and closed before launch, before any real customer data existed.", [
            "Inspector accounts see only their own work, not your staff data.",
            "Nobody can make themselves an admin or approve their own verification.",
            "Sellers’ registration cards and documents are private: only your team and the inspector see them.",
            "Identity documents are kept privately for five years after an account is deleted, as your privacy policy says.",
            "Paid lookup services can only be used by your inspectors and admins, with a daily limit.",
        ]),
        ("Buyer app", None, [
            "Resetting a password from the app works (before, every reset link was refused).",
            "Without internet the app keeps what is on screen and says clearly that there is no connection.",
            "A buyer’s profile can no longer be emptied by saving it while offline.",
            "Shipping and TÜV chosen on the car page carry over to the order, also when it is opened again later.",
            "On small phones the keyboard no longer hides fields or buttons, and Next moves through every form.",
            "A tap on a car that was sometimes ignored after coming back to the app now always works; we found the cause.",
            "A buyer approved while looking at a car can buy it straight away.",
        ]),
        ("Inspector app", None, [
            "Photos taken without signal stay in the inspection and upload when it is submitted.",
            "Coming back to an inspection keeps everything the inspector typed.",
            "Assigned inspections stay on the dashboard when the signal drops.",
            "New inspector registrations arrive complete, with the ID photo, and your admins are told.",
            "If an inspector refuses camera access, the app now offers a direct way to the phone settings.",
        ]),
        ("Website and admin", None, [
            "The admin dashboard shows real figures only, and Settings no longer show switches that do nothing.",
            "“Approve & List” really publishes the car, and every delivery step shows correctly.",
            "Invoices say “Vehicle price” instead of auction words.",
            "A cleanup of the database removed the slowdowns seen since late November.",
            "The home page, help pages and terms describe exactly what you offer.",
        ]),
        ("Languages", None, [
            "Every screen, email and notification reaches the customer in their language: English, German, French or Arabic.",
            "Prices and dates follow each language’s format, and port names are translated.",
            "German uses the polite “Sie” everywhere, and error messages are translated too.",
        ]),
    ],
    "h_new": "New: orders lock after payment, and your admins can change them",
    "new": (
        "When a buyer confirms payment and uploads the transfer receipt, the order locks. "
        "Shipping, port and TÜV can no longer be changed by the buyer, on the website, in the "
        "app or in the system itself, so the amount paid always matches the invoice. If a buyer "
        "asks for a change after paying, your admins make it themselves on the order page: they "
        "choose the new delivery and TÜV, see the old and the new total side by side, and save. "
        "The invoice is recalculated automatically and the buyer sees the new order straight away."
    ),
    "h_open": "Still open, and what happens next",
    "open": [
        ("Arabic layout on a real iPhone.", "Arabic text is correct everywhere; the mirrored right to left layout can only be confirmed on a real iPhone.", "We check it on an iPhone before launch, together with notifications, keyboard, camera and sharing."),
    ],
    "h_questions": "Two questions for you",
    "questions": [
        "The home page mentions an “OEM service history check”. Please confirm you offer this; otherwise we will reword it.",
        "Most pages of the admin website are in English (the menu is translated). Tell us if your team needs another language.",
    ],
    "h_ready": "Ready for launch",
    "live_label": "Live now",
    "live": [
        "Both apps are in the App Store: XportACar and XportACar Inspector. Today’s improvements arrive automatically the next time each app is opened, with no store review.",
        "The website is live with the coming soon page, and 42 people have already signed up for the launch.",
        "The admin website is ready for inspections, listings, buyer verification, invoices and payments.",
        "Market prices for the UAE and the EU are built and stay switched off until your keys are in.",
    ],
    "steps_label": "Your remaining steps",
    "steps": [
        "Create your accounts with the four outside services we use: Vincario (vehicle data and EU prices), Auto.dev (vehicle data), Apify (UAE prices) and Resend (emails).",
        "Add the keys in Admin → Integrations. We do this together on launch day; keys are never sent by email or chat.",
        "Then we switch the marketplace live: the coming soon page goes off, market prices go on, and we check that every service works.",
    ],
    "closing": "Thank you for the trust. We are ready when you are.",
    "sign_name": "Chase Bitz",
    "sign_company": "Bradshaw Automation",
    "next_label": "Next step:",
    "footer": "Bradshaw Automation  ·  XportACar testing report  ·  December 2026",
    "page": "Page {n} of {t}",
}

DE = {
    "lang": "de",
    "prepared": "Erstellt für XportACar",
    "band_right": ["Testbericht", "Dezember 2026"],
    "title": "XportACar: Prüfung und Apptests im Dezember",
    "subtitle": "Bericht für Simon  ·  15. Dezember 2026",
    "intro": (
        "Simon, hier ist der Stand von XportACar nach der Arbeit dieses Monats. Wir sind die "
        "ganze Plattform in zwei Schritten durchgegangen: zuerst eine vollständige Prüfung der "
        "Website, beider Apps und der Systeme dahinter, danach haben wir beide Apps wirklich "
        "benutzt, so wie Ihre Käufer und Inspektoren es tun werden. Alles, was wir gefunden "
        "haben, ist behoben und live, auch die kleinen Punkte, die nach den Tests noch offen "
        "waren. Was bleibt, ist eine Prüfung auf einem echten iPhone; sie steht am Ende, mit "
        "dem nächsten Schritt."
    ),
    "h_checked": "Was wir geprüft haben",
    "checked": (
        "Jede Ansicht der App für Käufer, der App für Inspektoren und der Adminwebsite. Auf "
        "kleinen und großen Telefonen, auf Englisch, Deutsch, Französisch und Arabisch, mit "
        "großer Schrift und dunklem Modus. Wir haben jedes Formular mit der Tastatur ausgefüllt, "
        "Fotos aufgenommen und hochgeladen und langsames sowie fehlendes Internet getestet. Wir "
        "haben uns angemeldet und wieder abgemeldet, Passwörter zurückgesetzt, Käufer und Inspektoren "
        "registriert und Bestellungen bis zu Rechnung, Zahlung und Lieferung durchgespielt."
    ),
    "h_numbers": "Die Zahlen",
    "num_cards": [("128", "Punkte gefunden"), ("128", "behoben"), ("10", "Testrunden")],
    "num_table_head": ["", "Gefunden", "Behoben", "Noch offen"],
    "num_table": [
        ["Prüfung im Dezember", "35", "35", "0"],
        ["Apptests", "93", "93", "0"],
    ],
    "num_note": (
        "Die letzte Testrunde hat nichts Neues gefunden, und die kleinen Punkte, die nach den "
        "Tests noch offen waren, sind jetzt ebenfalls behoben."
    ),
    "h_fixed": "Was wir gefunden und behoben haben",
    "groups": [
        ("Zahlungen und Rechnungen", None, [
            "Rechnungen, auch als PDF, zeigen immer, was wir tatsächlich berechnen; die Beträge lassen sich nicht mehr verändern.",
            "„Verify payment received“ in der Adminwebsite markiert die Rechnung jetzt wirklich als bezahlt.",
            "Die Preise auf der Fahrzeugseite und der Bestellseite stimmen centgenau mit der Rechnung überein, 2,9 % Gebühr inklusive.",
            "Lieferpreise hängen nicht mehr von der Schreibweise einer Stadt ab, und der gewählte Hafen wird in der Bestellung gespeichert.",
            "Die Zahlung wird mit der Bestellung abgeglichen, die der Käufer sieht, auch wenn er sie auf einem anderen Gerät geändert hat.",
        ]),
        ("Datenschutz und Sicherheit", "Alles vor dem Start entdeckt und geschlossen, bevor echte Kundendaten existierten.", [
            "Konten von Inspektoren sehen nur ihre eigene Arbeit, nicht die Daten Ihres Teams.",
            "Niemand kann sich selbst zum Admin machen oder die eigene Prüfung freigeben.",
            "Zulassungskarten und Dokumente der Verkäufer sind privat: nur Ihr Team und der Inspektor sehen sie.",
            "Ausweisdokumente werden nach dem Löschen eines Kontos fünf Jahre lang privat aufbewahrt, wie es Ihre Datenschutzerklärung sagt.",
            "Kostenpflichtige Abfragedienste können nur Ihre Inspektoren und Admins nutzen, mit einem Tageslimit.",
        ]),
        ("App für Käufer", None, [
            "Das Zurücksetzen des Passworts aus der App funktioniert (vorher wurde jeder Link abgelehnt).",
            "Ohne Internet behält die App, was auf dem Bildschirm steht, und sagt klar, dass keine Verbindung besteht.",
            "Das Profil eines Käufers kann nicht mehr geleert werden, wenn er es ohne Verbindung speichert.",
            "Versand und TÜV, auf der Fahrzeugseite gewählt, werden in die Bestellung übernommen, auch wenn sie später erneut geöffnet wird.",
            "Auf kleinen Telefonen verdeckt die Tastatur keine Felder und Knöpfe mehr, und „Weiter“ führt durch jedes Formular.",
            "Das Antippen eines Fahrzeugs, das nach der Rückkehr in die App manchmal ignoriert wurde, funktioniert jetzt immer; wir haben die Ursache gefunden.",
            "Ein Käufer, der freigegeben wird, während er ein Fahrzeug ansieht, kann es sofort kaufen.",
        ]),
        ("App für Inspektoren", None, [
            "Fotos ohne Empfang bleiben in der Inspektion und werden beim Absenden hochgeladen.",
            "Wer zu einer Inspektion zurückkehrt, findet alles wieder, was er eingegeben hat.",
            "Zugewiesene Inspektionen bleiben auf der Übersicht, wenn der Empfang abbricht.",
            "Neue Registrierungen von Inspektoren kommen vollständig an, mit Ausweisfoto, und Ihre Admins werden informiert.",
            "Verweigert ein Inspektor den Kamerazugriff, bietet die App jetzt einen direkten Weg in die Einstellungen des Telefons.",
        ]),
        ("Website und Admin", None, [
            "Die Übersicht im Adminbereich zeigt nur echte Zahlen, und die Einstellungen zeigen keine Schalter mehr, die nichts tun.",
            "„Approve & List“ veröffentlicht das Fahrzeug wirklich, und jeder Lieferschritt wird richtig angezeigt.",
            "Rechnungen sagen „Fahrzeugpreis“ statt Begriffen aus Auktionen.",
            "Eine Bereinigung der Datenbank hat die Verlangsamungen seit Ende November beseitigt.",
            "Startseite, Hilfe und Bedingungen beschreiben genau, was Sie anbieten.",
        ]),
        ("Sprachen", None, [
            "Jede Ansicht, jede Mail und jede Benachrichtigung erreicht den Kunden in seiner Sprache: Englisch, Deutsch, Französisch oder Arabisch.",
            "Preise und Daten folgen dem Format jeder Sprache, und die Hafennamen sind übersetzt.",
            "Auf Deutsch wird überall gesiezt, und auch Fehlermeldungen sind übersetzt.",
        ]),
    ],
    "h_new": "Neu: Bestellungen sperren sich nach der Zahlung, und Ihre Admins können sie weiterhin ändern",
    "new": (
        "Sobald ein Käufer die Zahlung bestätigt und den Überweisungsbeleg hochlädt, wird die "
        "Bestellung gesperrt. Versand, Hafen und TÜV kann der Käufer dann nicht mehr ändern, "
        "weder auf der Website noch in der App noch im System selbst. So stimmt der gezahlte "
        "Betrag immer mit der Rechnung überein. Bittet ein Käufer nach der Zahlung um eine "
        "Änderung, nehmen Ihre Admins sie selbst auf der Bestellseite vor: Sie wählen die neue "
        "Lieferung und den TÜV, sehen den bisherigen und den neuen Gesamtbetrag nebeneinander "
        "und speichern. Die Rechnung wird automatisch neu berechnet, und der Käufer sieht sofort "
        "die neue Bestellung."
    ),
    "h_open": "Noch offen, und wie es weitergeht",
    "open": [
        ("Arabische Darstellung auf einem echten iPhone.", "Der arabische Text ist überall korrekt; die gespiegelte Darstellung von rechts nach links lässt sich nur auf einem echten iPhone bestätigen.", "Wir prüfen sie vor dem Start auf einem iPhone, zusammen mit Benachrichtigungen, Tastatur, Kamera und Teilen."),
    ],
    "h_questions": "Zwei Fragen an Sie",
    "questions": [
        "Die Startseite nennt einen „OEM service history check“. Bitte bestätigen Sie, dass Sie das anbieten; sonst formulieren wir es um.",
        "Die meisten Seiten der Adminwebsite sind auf Englisch (das Menü ist übersetzt). Sagen Sie uns, wenn Ihr Team eine andere Sprache braucht.",
    ],
    "h_ready": "Bereit für den Start",
    "live_label": "Schon live",
    "live": [
        "Beide Apps sind im App Store: XportACar und XportACar Inspector. Die heutigen Verbesserungen kommen automatisch beim nächsten Öffnen der App an, ohne neue Prüfung durch den Store.",
        "Die Website ist mit der Seite „Demnächst verfügbar“ live, und 42 Personen haben sich bereits für den Start eingetragen.",
        "Die Adminwebsite ist bereit für Inspektionen, Inserate, die Prüfung von Käufern, Rechnungen und Zahlungen.",
        "Marktpreise für die VAE und die EU sind fertig und bleiben ausgeschaltet, bis Ihre Schlüssel hinterlegt sind.",
    ],
    "steps_label": "Ihre letzten Schritte",
    "steps": [
        "Legen Sie Ihre Konten bei den vier externen Diensten an, die wir nutzen: Vincario (Fahrzeugdaten und Preise in der EU), Auto.dev (Fahrzeugdaten), Apify (Preise in den VAE) und Resend (Mails).",
        "Hinterlegen Sie die Schlüssel unter Admin → Integrations. Das machen wir gemeinsam am Starttag; Schlüssel werden nie per Mail oder Chat verschickt.",
        "Danach schalten wir den Marktplatz live: die Seite „Demnächst verfügbar“ geht aus, die Marktpreise gehen an, und wir prüfen, dass jeder Dienst funktioniert.",
    ],
    "closing": "Vielen Dank für Ihr Vertrauen. Wir sind bereit, sobald Sie es sind.",
    "sign_name": "Chase Bitz",
    "sign_company": "Bradshaw Automation",
    "next_label": "Nächster Schritt:",
    "footer": "Bradshaw Automation  ·  XportACar Testbericht  ·  Dezember 2026",
    "page": "Seite {n} von {t}",
}
