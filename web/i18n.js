/**
 * Xotira v25 — Comprehensive Multi-Language Internationalization (i18n + RTL) & Accessibility Controller
 * Supported languages: EN, UZ, RU, TR, ES, AR (automatic RTL layout flip)
 */

export const LANGUAGES = [
  {code: "en", label: "English", dir: "ltr"},
  {code: "uz", label: "O‘zbekcha", dir: "ltr"},
  {code: "ru", label: "Русский", dir: "ltr"},
  {code: "tr", label: "Türkçe", dir: "ltr"},
  {code: "es", label: "Español", dir: "ltr"},
  {code: "ar", label: "العربية", dir: "rtl"},
];

const DICT = {
  en: {
    "gate-stats-title": "One step before you start", "gate-stats-text": "This test version of Memory map shares anonymous usage statistics so problems can be found and fixed. Your notes, titles, files, password and IP address are never sent.", "gate-stats-agree": "Agree and continue", "gate-stats-quit": "Lock and close", "fb-open": "Send feedback", "fb-title": "Report a problem or suggest an idea", "fb-kind": "Type", "fb-bug": "Problem", "fb-idea": "Idea", "fb-other": "Other", "fb-message": "Your message", "fb-contact": "Contact (optional, only if you want an answer)", "fb-note": "Only what you write here is sent, together with the app version and platform. Your notes are never attached.", "fb-send": "Send", "fb-cancel": "Cancel", "fb-thanks": "Thank you! Your message was sent.",
    "stats-title": "Help improve Memory map", "stats-text": "Share anonymous usage statistics: which features are used and how many notes you have (as a range). Never your notes, titles, files, password or IP address. You can switch this off at any time.", "stats-yes": "Share anonymous statistics", "stats-no": "No thanks", "stats-preview": "See exactly what is sent", "stats-on": "Usage statistics: on (turn off)", "stats-off": "Usage statistics: off (turn on)",
    "nav-home": "Home", "home-new": "New note", "home-today": "Today's note", "home-template": "From template", "home-import": "Import notes", "home-recent": "Recently edited", "home-due": "Due soon", "home-start": "Get started", "home-step-note": "Write your first note", "home-step-link": "Link two notes with [[double brackets]]", "home-step-backup": "Save an encrypted backup", "home-dismiss": "Hide", "home-empty": "Nothing here yet.", "home-welcome": "Your notes are encrypted on this device.", "home-pw-warning": "Keep your password safe. After creating the vault, generate a one-time recovery key so you can reset the password if you forget it.", "home-samples": "Add sample notes", "home-open-graph": "Open 3D graph", "home-overdue": "overdue", "greet-morning": "Good morning", "greet-day": "Good afternoon", "greet-evening": "Good evening",
    "nav-map": "3D graph", "nav-mind": "Mind map", "nav-db": "Databases",
    "nav-calendar": "Calendar", "nav-roadmaps": "Roadmaps", "daily-note": "Daily note",
    "study-vault": "Flashcards", "open-templates": "Templates", "show-files": "Files",
    "tab-map": "Graph", "tab-mind": "Mind map", "tab-db": "Databases",
    "share-note": "Share", "study-note": "Study", "note-history": "History",
    "draw-note": "Drawing", "voice-note": "Voice", "trash": "Trash", "lock": "Lock",
    "list-heading": "Notes", "search-ph": "Filter…", "cmd-search": "Search",
    "favorites": "Favorites", "import-btn": "Import", "empty-trash": "Clear",
    "add-file": "+ Add file", "find-file-ph": "Find a file…",
    "note-attachments": "Attachments", "note-mind-new": "+ Mind map", "word-goal": "Goal",
    "cycle-cover": "Cover", "prop-status-lbl": "Status", "prop-reminder-lbl": "Remind at",
    "prop-tags-lbl": "Tags", "prop-type-lbl": "Note type", "note-relations": "Relationships",
    "tags-ph": "Add comma-separated tags…", "title-ph": "Untitled",
    "details": "Details", "add-file-inline": "+ File", "contents": "Contents",
    "backlinks": "Backlinks", "outlinks": "Outgoing links", "mentions": "Unlinked mentions",
    "remove": "Move to Trash", "restore": "Restore", "purge-note": "Delete",
    "select-note": "Select a note.", "drop-hint": "Drop files or images here",
    "map-import": "Choose folder", "examples": "Add sample notes",
    "graph-search-ph": "Find a note or file", "focus": "Isolate", "labels": "Labels",
    "living-toggle": "Motion", "path-btn": "Path", "manual-graph": "Manual",
    "relayout": "Auto arrange", "fit": "Fit", "all-topics": "All topics",
    "m-onboarding": "Profession workspaces…", "m-bibtex": "Import BibTeX citation…",
    "m-clipper": "Web Clipper…", "m-docx": "Export current note (.docx)",
    "m-epub": "Export current note (.epub)", "m-folder": "Import vault folder",
    "m-import": "Import file (.md / .txt)", "m-md-zip": "Import Markdown ZIP",
    "m-web-zip": "Import Web Export ZIP", "m-props": "Import legacy note properties",
    "m-enc-exp": "Send encrypted ZIP to account…", "m-enc-imp": "Import encrypted account ZIP…",
    "m-exp-md": "Export Markdown (.zip)", "m-exp-port": "Export portable vault (.zip)",
    "m-exp-brain": "Export AI Brain (.json)", "m-backup": "Encrypted backup (.xotira)",
    "db-table": "Table", "db-kanban": "Kanban", "db-gantt": "Timeline",
    "db-tasks": "Tasks", "db-gallery": "Gallery", "db-calendar": "Calendar", "db-roadmaps": "Roadmaps",
    "timer-title": "Focus Timer", "timer-start": "Start", "timer-pause": "Pause",
    "timer-reset": "Reset", "timer-ready": "Ready", "timer-running": "Focusing…",
    "timer-paused": "Paused", "timer-done": "Session complete!", "timer-custom": "Minutes",
    "timer-set": "Set", "timer-p25": "Focus 25m", "timer-p50": "Deep 50m",
    "timer-p5": "Break 5m", "timer-p15": "Long 15m",
    "fc-title": "Flashcards", "fc-tab-study": "Study", "fc-tab-manage": "Manage cards",
    "fc-new-q": "Question (front)", "fc-new-a": "Answer (back)", "fc-add": "+ Add card",
    "fc-save": "Save", "fc-cancel": "Cancel", "fc-edit": "Edit", "fc-delete": "Delete",
    "fc-show": "Show answer", "fc-empty": "No flashcards yet. Add your first card in Manage cards!",
    "fc-custom": "Custom", "fc-from-note": "Note", "fc-again": "Again", "fc-hard": "Hard",
    "fc-good": "Good", "fc-easy": "Easy", "fc-click-hint": "Click card or press Space to show answer",
    "fc-done-title": "Session complete!", "fc-done-sub": "reviews saved to your schedule.",
    "fc-close": "Close", "fc-restart": "Study again",
    "gate-pw": "Password", "gate-pw-confirm": "Confirm password",
    "file-tab-close": "Close file tab", "dlg-close": "Close", "dlg-cancel": "Cancel", "dlg-create": "Create",
    "dlg-new-note": "New note", "dlg-templates": "Templates", "dlg-a11y": "Accessibility & Reading",
    "dlg-share": "Public note link", "dlg-search": "Search vault",
  },
  uz: {
    "gate-stats-title": "Boshlashdan oldin bitta qadam", "gate-stats-text": "Memory map'ning bu sinov versiyasi muammolarni topish va tuzatish uchun anonim foydalanish statistikasini yuboradi. Qaydlaringiz, sarlavhalar, fayllar, parol va IP manzilingiz hech qachon yuborilmaydi.", "gate-stats-agree": "Roziman, davom etish", "gate-stats-quit": "Qulflash va yopish", "fb-open": "Fikr yuborish", "fb-title": "Muammo haqida xabar bering yoki g‘oya taklif qiling", "fb-kind": "Turi", "fb-bug": "Muammo", "fb-idea": "G‘oya", "fb-other": "Boshqa", "fb-message": "Xabaringiz", "fb-contact": "Aloqa (ixtiyoriy, javob olmoqchi bo‘lsangiz)", "fb-note": "Faqat shu yerga yozganingiz, ilova versiyasi va platforma bilan birga yuboriladi. Qaydlaringiz hech qachon qo‘shilmaydi.", "fb-send": "Yuborish", "fb-cancel": "Bekor qilish", "fb-thanks": "Rahmat! Xabaringiz yuborildi.",
    "stats-title": "Memory map'ni yaxshilashga yordam bering", "stats-text": "Anonim statistikani ulashing: qaysi funksiyalar ishlatilishi va nechta qaydingiz borligi (oraliq sifatida). Qaydlaringiz, sarlavhalar, fayllar, parol va IP manzil hech qachon yuborilmaydi. Buni istalgan vaqtda o‘chirishingiz mumkin.", "stats-yes": "Anonim statistikani ulashish", "stats-no": "Yo‘q, rahmat", "stats-preview": "Aynan nima yuborilishini ko‘rish", "stats-on": "Foydalanish statistikasi: yoqilgan (o‘chirish)", "stats-off": "Foydalanish statistikasi: o‘chiq (yoqish)",
    "nav-home": "Bosh sahifa", "home-new": "Yangi qayd", "home-today": "Bugungi qayd", "home-template": "Shablondan", "home-import": "Qaydlarni import qilish", "home-recent": "Yaqinda tahrirlangan", "home-due": "Muddati yaqin", "home-start": "Boshlash", "home-step-note": "Birinchi qaydingizni yozing", "home-step-link": "Ikki qaydni [[qo‘sh qavs]] bilan bog‘lang", "home-step-backup": "Shifrlangan zaxira nusxa saqlang", "home-dismiss": "Yashirish", "home-empty": "Hozircha hech narsa yo‘q.", "home-welcome": "Qaydlaringiz shu qurilmada shifrlangan.", "home-pw-warning": "Parolingizni xavfsiz joyda saqlang. Omborni yaratgach, parolni unutib qo‘ygan holat uchun bir martalik tiklash kalitini yarating.", "home-samples": "Namuna qaydlarni qo‘shish", "home-open-graph": "3D grafni ochish", "home-overdue": "muddati o‘tgan", "greet-morning": "Xayrli tong", "greet-day": "Xayrli kun", "greet-evening": "Xayrli kech",
    "nav-map": "3D xarita", "nav-mind": "Aql xaritasi", "nav-db": "Bazalar",
    "nav-calendar": "Kalendar", "nav-roadmaps": "Yo‘l xaritasi", "daily-note": "Kundalik",
    "study-vault": "Kartochkalar", "open-templates": "Shablonlar", "show-files": "Fayllar",
    "tab-map": "Xarita", "tab-mind": "Aql xaritasi", "tab-db": "Bazalar",
    "share-note": "Ulashish", "study-note": "Takrorlash", "note-history": "Tarix",
    "draw-note": "Chizma", "voice-note": "Ovoz", "trash": "Savat", "lock": "Qulflash",
    "list-heading": "Qaydlar", "search-ph": "Saralash…", "cmd-search": "Qidirish",
    "favorites": "Tanlanganlar", "import-btn": "Import", "empty-trash": "Tozalash",
    "add-file": "+ Fayl qo‘shish", "find-file-ph": "Fayl qidirish…",
    "note-attachments": "Biriktirmalar", "note-mind-new": "+ Aql xaritasi", "word-goal": "Maqsad",
    "cycle-cover": "Muqova", "prop-status-lbl": "Holat", "prop-reminder-lbl": "Eslatma",
    "prop-tags-lbl": "Teglar", "prop-type-lbl": "Qayd turi", "note-relations": "Bog‘lanishlar",
    "tags-ph": "Teglarni vergul bilan yozing…", "title-ph": "Sarlavhasiz",
    "details": "Tafsilotlar", "add-file-inline": "+ Fayl", "contents": "Mundarija",
    "backlinks": "Kiruvchi havolalar", "outlinks": "Chiquvchi havolalar", "mentions": "Bog‘lanmagan eslatmalar",
    "remove": "Savatga tashlash", "restore": "Tiklash", "purge-note": "O‘chirish",
    "select-note": "Qayd tanlang.", "drop-hint": "Rasm yoki faylni shu yerga tashlang",
    "map-import": "Papka tanlash", "examples": "Namuna qaydlar",
    "graph-search-ph": "Qayd yoki fayl qidirish", "focus": "Aloqalarni ajratish", "labels": "Yorliqlar",
    "living-toggle": "Harakat", "path-btn": "Yo‘l", "manual-graph": "Qo‘lda",
    "relayout": "Avto-tartib", "fit": "Moslash", "all-topics": "Barcha mavzular",
    "m-onboarding": "Soha ish maydonlari…", "m-bibtex": "BibTeX iqtibos importi…",
    "m-clipper": "Web Clipper…", "m-docx": "Joriy qayd (.docx)",
    "m-epub": "Joriy qayd (.epub)", "m-folder": "Papka import qilish",
    "m-import": "Fayl import (.md / .txt)", "m-md-zip": "Markdown ZIP importi",
    "m-web-zip": "Web Export ZIP importi", "m-props": "Eski xususiyatlarni import qilish",
    "m-enc-exp": "Boshqa akkauntga shifrlangan ZIP…", "m-enc-imp": "Shifrlangan akkaunt ZIP importi…",
    "m-exp-md": "Markdown eksport (.zip)", "m-exp-port": "Ko‘chma baza eksporti (.zip)",
    "m-exp-brain": "AI Brain eksporti (.json)", "m-backup": "Shifrlangan zaxira (.xotira)",
    "db-table": "Jadval", "db-kanban": "Kanban", "db-gantt": "Vaqt chizig‘i",
    "db-tasks": "Vazifalar", "db-gallery": "Galereya", "db-calendar": "Kalendar", "db-roadmaps": "Yo‘l xaritasi",
    "timer-title": "Fokus taymeri", "timer-start": "Boshlash", "timer-pause": "Pauza",
    "timer-reset": "Qayta boshlash", "timer-ready": "Tayyor", "timer-running": "Fokus jarayonida…",
    "timer-paused": "To‘xtatilgan", "timer-done": "Sessiya tugadi!", "timer-custom": "Daqiqa",
    "timer-set": "O‘rnatish", "timer-p25": "Fokus 25d", "timer-p50": "Chuqur 50d",
    "timer-p5": "Tanaffus 5d", "timer-p15": "Katta 15d",
    "fc-title": "Kartochkalar (Flashcards)", "fc-tab-study": "Takrorlash", "fc-tab-manage": "Boshqarish",
    "fc-new-q": "Savol (old tomoni)", "fc-new-a": "Javob (orqa tomoni)", "fc-add": "+ Kartochka qo‘shish",
    "fc-save": "Saqlash", "fc-cancel": "Bekor qilish", "fc-edit": "Tahrirlash", "fc-delete": "O‘chirish",
    "fc-show": "Javobni ko‘rish", "fc-empty": "Hali kartochkalar yo‘q. «Boshqarish» bo‘limida yangi kartochka yarating!",
    "fc-custom": "Shaxsiy", "fc-from-note": "Qayddan", "fc-again": "Qayta", "fc-hard": "Qiyin",
    "fc-good": "Yaxshi", "fc-easy": "Oson", "fc-click-hint": "Javobni ko‘rish uchun kartochkani bosing yoki Space",
    "fc-done-title": "Mashq yakunlandi!", "fc-done-sub": "ta takrorlash jadvalga saqlandi.",
    "fc-close": "Yopish", "fc-restart": "Yana boshlash",
    "gate-pw": "Parol", "gate-pw-confirm": "Parolni tasdiqlang",
    "file-tab-close": "Fayl tabini yopish", "dlg-close": "Yopish", "dlg-cancel": "Bekor qilish", "dlg-create": "Yaratish",
    "dlg-new-note": "Yangi qayd", "dlg-templates": "Shablonlar", "dlg-a11y": "O‘qish va qulaylik",
    "dlg-share": "Ommaviy qayd havolasi", "dlg-search": "Bazadan qidirish",
  },
  ru: {
    "gate-stats-title": "Один шаг перед началом", "gate-stats-text": "Эта тестовая версия Memory map отправляет анонимную статистику использования, чтобы находить и исправлять проблемы. Ваши заметки, заголовки, файлы, пароль и IP-адрес никогда не отправляются.", "gate-stats-agree": "Согласен, продолжить", "gate-stats-quit": "Заблокировать и закрыть", "fb-open": "Отправить отзыв", "fb-title": "Сообщить о проблеме или предложить идею", "fb-kind": "Тип", "fb-bug": "Проблема", "fb-idea": "Идея", "fb-other": "Другое", "fb-message": "Ваше сообщение", "fb-contact": "Контакт (необязательно, если хотите получить ответ)", "fb-note": "Отправляется только то, что вы напишете здесь, вместе с версией приложения и платформой. Ваши заметки никогда не прикрепляются.", "fb-send": "Отправить", "fb-cancel": "Отмена", "fb-thanks": "Спасибо! Сообщение отправлено.",
    "stats-title": "Помогите улучшить Memory map", "stats-text": "Делитесь анонимной статистикой: какие функции используются и сколько у вас заметок (диапазоном). Никогда не отправляются ваши заметки, заголовки, файлы, пароль или IP-адрес. Это можно отключить в любой момент.", "stats-yes": "Делиться анонимной статистикой", "stats-no": "Нет, спасибо", "stats-preview": "Посмотреть, что именно отправляется", "stats-on": "Статистика использования: включена (выключить)", "stats-off": "Статистика использования: выключена (включить)",
    "nav-home": "Главная", "home-new": "Новая заметка", "home-today": "Заметка на сегодня", "home-template": "Из шаблона", "home-import": "Импорт заметок", "home-recent": "Недавно изменённые", "home-due": "Скоро срок", "home-start": "Начало работы", "home-step-note": "Напишите первую заметку", "home-step-link": "Свяжите две заметки через [[двойные скобки]]", "home-step-backup": "Сохраните зашифрованную копию", "home-dismiss": "Скрыть", "home-empty": "Пока ничего нет.", "home-welcome": "Ваши заметки зашифрованы на этом устройстве.", "home-pw-warning": "Храните пароль в надёжном месте. После создания хранилища создайте одноразовый ключ восстановления на случай, если забудете пароль.", "home-samples": "Добавить примеры заметок", "home-open-graph": "Открыть 3D-граф", "home-overdue": "просрочено", "greet-morning": "Доброе утро", "greet-day": "Добрый день", "greet-evening": "Добрый вечер",
    "nav-map": "3D граф", "nav-mind": "Интеллект-карта", "nav-db": "Базы данных",
    "nav-calendar": "Календарь", "nav-roadmaps": "Дорожные карты", "daily-note": "Дневник",
    "study-vault": "Карточки", "open-templates": "Шаблоны", "show-files": "Файлы",
    "tab-map": "Граф", "tab-mind": "Карта мыслей", "tab-db": "Базы",
    "share-note": "Поделиться", "study-note": "Учить", "note-history": "История",
    "draw-note": "Рисунок", "voice-note": "Голос", "trash": "Корзина", "lock": "Блокировка",
    "list-heading": "Заметки", "search-ph": "Фильтр…", "cmd-search": "Поиск",
    "favorites": "Избранное", "import-btn": "Импорт", "empty-trash": "Очистить",
    "add-file": "+ Добавить файл", "find-file-ph": "Найти файл…",
    "note-attachments": "Вложения", "note-mind-new": "+ Карта", "word-goal": "Цель",
    "cycle-cover": "Обложка", "prop-status-lbl": "Статус", "prop-reminder-lbl": "Напомнить",
    "prop-tags-lbl": "Теги", "prop-type-lbl": "Тип заметки", "note-relations": "Связи",
    "tags-ph": "Теги через запятую…", "title-ph": "Без названия",
    "details": "Детали", "add-file-inline": "+ Файл", "contents": "Содержание",
    "backlinks": "Обратные ссылки", "outlinks": "Исходящие ссылки", "mentions": "Упоминания",
    "remove": "В корзину", "restore": "Восстановить", "purge-note": "Удалить",
    "select-note": "Выберите заметку.", "drop-hint": "Перетащите файлы сюда",
    "map-import": "Выбрать папку", "examples": "Примеры заметок",
    "graph-search-ph": "Найти узел…", "focus": "Глубина связей", "labels": "Подписи",
    "living-toggle": "Движение", "path-btn": "Путь", "manual-graph": "Вручную",
    "relayout": "Авто-раскладка", "fit": "По экрану", "all-topics": "Все темы",
    "m-onboarding": "Рабочие пространства…", "m-bibtex": "Импорт BibTeX…",
    "m-clipper": "Web Clipper…", "m-docx": "Экспорт заметки (.docx)",
    "m-epub": "Экспорт заметки (.epub)", "m-folder": "Импорт папки",
    "m-import": "Импорт файла (.md / .txt)", "m-md-zip": "Импорт Markdown ZIP",
    "m-web-zip": "Импорт Web ZIP", "m-props": "Импорт старых свойств",
    "m-enc-exp": "Отправить зашифрованный ZIP…", "m-enc-imp": "Импорт зашифрованного ZIP…",
    "m-exp-md": "Экспорт Markdown (.zip)", "m-exp-port": "Экспорт портативной базы (.zip)",
    "m-exp-brain": "Экспорт AI Brain (.json)", "m-backup": "Зашифрованная копия (.xotira)",
    "db-table": "Таблица", "db-kanban": "Канбан", "db-gantt": "Шкала",
    "db-tasks": "Задачи", "db-gallery": "Галерея", "db-calendar": "Календарь", "db-roadmaps": "Планы",
    "timer-title": "Таймер фокуса", "timer-start": "Старт", "timer-pause": "Пауза",
    "timer-reset": "Сброс", "timer-ready": "Готов", "timer-running": "Фокус…",
    "timer-paused": "На паузе", "timer-done": "Сессия завершена!", "timer-custom": "Минуты",
    "timer-set": "Задать", "timer-p25": "Фокус 25м", "timer-p50": "Глубокий 50м",
    "timer-p5": "Перерыв 5м", "timer-p15": "Отдых 15м",
    "fc-title": "Карточки", "fc-tab-study": "Учить", "fc-tab-manage": "Управление",
    "fc-new-q": "Вопрос (лицевая сторона)", "fc-new-a": "Ответ (обратная сторона)", "fc-add": "+ Добавить",
    "fc-save": "Сохранить", "fc-cancel": "Отмена", "fc-edit": "Изменить", "fc-delete": "Удалить",
    "fc-show": "Показать ответ", "fc-empty": "Карточек пока нет. Создайте первую во вкладке «Управление»!",
    "fc-custom": "Своя", "fc-from-note": "Заметка", "fc-again": "Снова", "fc-hard": "Трудно",
    "fc-good": "Хорошо", "fc-easy": "Легко", "fc-click-hint": "Нажмите на карточку или Space для ответа",
    "fc-done-title": "Сессия завершена!", "fc-done-sub": "повторений сохранено.",
    "fc-close": "Закрыть", "fc-restart": "Повторить снова",
    "gate-pw": "Пароль", "gate-pw-confirm": "Подтвердите пароль",
    "file-tab-close": "Закрыть вкладку файла", "dlg-close": "Закрыть", "dlg-cancel": "Отмена", "dlg-create": "Создать",
    "dlg-new-note": "Новая заметка", "dlg-templates": "Шаблоны", "dlg-a11y": "Чтение и доступность",
    "dlg-share": "Публичная ссылка", "dlg-search": "Поиск по базе",
  },
  tr: {
    "gate-stats-title": "Başlamadan önce bir adım", "gate-stats-text": "Memory map'in bu test sürümü, sorunları bulup düzeltmek için anonim kullanım istatistikleri paylaşır. Notlarınız, başlıklar, dosyalar, parolanız ve IP adresiniz asla gönderilmez.", "gate-stats-agree": "Kabul ediyorum, devam et", "gate-stats-quit": "Kilitle ve kapat", "fb-open": "Geri bildirim gönder", "fb-title": "Sorun bildirin veya fikir önerin", "fb-kind": "Tür", "fb-bug": "Sorun", "fb-idea": "Fikir", "fb-other": "Diğer", "fb-message": "Mesajınız", "fb-contact": "İletişim (isteğe bağlı, yanıt istiyorsanız)", "fb-note": "Yalnızca burada yazdıklarınız, uygulama sürümü ve platformla birlikte gönderilir. Notlarınız asla eklenmez.", "fb-send": "Gönder", "fb-cancel": "İptal", "fb-thanks": "Teşekkürler! Mesajınız gönderildi.",
    "stats-title": "Memory map'i geliştirmeye yardım edin", "stats-text": "Anonim kullanım istatistiği paylaşın: hangi özellikler kullanılıyor ve kaç notunuz var (aralık olarak). Notlarınız, başlıklar, dosyalar, parola veya IP adresiniz asla gönderilmez. İstediğiniz zaman kapatabilirsiniz.", "stats-yes": "Anonim istatistik paylaş", "stats-no": "Hayır, teşekkürler", "stats-preview": "Tam olarak ne gönderildiğini gör", "stats-on": "Kullanım istatistiği: açık (kapat)", "stats-off": "Kullanım istatistiği: kapalı (aç)",
    "nav-home": "Ana sayfa", "home-new": "Yeni not", "home-today": "Bugünün notu", "home-template": "Şablondan", "home-import": "Notları içe aktar", "home-recent": "Son düzenlenenler", "home-due": "Tarihi yaklaşanlar", "home-start": "Başlarken", "home-step-note": "İlk notunuzu yazın", "home-step-link": "İki notu [[çift köşeli parantez]] ile bağlayın", "home-step-backup": "Şifreli bir yedek kaydedin", "home-dismiss": "Gizle", "home-empty": "Henüz bir şey yok.", "home-welcome": "Notlarınız bu cihazda şifrelidir.", "home-pw-warning": "Parolanızı güvenli bir yerde saklayın. Kasayı oluşturduktan sonra parolanızı unutmanız durumunda tek kullanımlık bir kurtarma anahtarı oluşturun.", "home-samples": "Örnek notlar ekle", "home-open-graph": "3B grafiği aç", "home-overdue": "gecikmiş", "greet-morning": "Günaydın", "greet-day": "İyi günler", "greet-evening": "İyi akşamlar",
    "nav-map": "3D grafik", "nav-mind": "Zihin haritası", "nav-db": "Veritabanları",
    "nav-calendar": "Takvim", "nav-roadmaps": "Yol haritaları", "daily-note": "Günlük not",
    "study-vault": "Bilgi kartları", "open-templates": "Şablonlar", "show-files": "Dosyalar",
    "tab-map": "Grafik", "tab-mind": "Zihin haritası", "tab-db": "Veritabanı",
    "share-note": "Paylaş", "study-note": "Çalış", "note-history": "Geçmiş",
    "draw-note": "Çizim", "voice-note": "Ses", "trash": "Çöp", "lock": "Kilitle",
    "list-heading": "Notlar", "search-ph": "Filtrele…", "cmd-search": "Ara",
    "favorites": "Favoriler", "import-btn": "İçe aktar", "empty-trash": "Temizle",
    "add-file": "+ Dosya ekle", "find-file-ph": "Dosya bul…",
    "note-attachments": "Ekler", "note-mind-new": "+ Zihin haritası", "word-goal": "Hedef",
    "cycle-cover": "Kapak", "prop-status-lbl": "Durum", "prop-reminder-lbl": "Hatırlatıcı",
    "prop-tags-lbl": "Etiketler", "prop-type-lbl": "Not türü", "note-relations": "İlişkiler",
    "tags-ph": "Virgülle ayrılmış etiketler…", "title-ph": "Başlıksız",
    "details": "Detaylar", "add-file-inline": "+ Dosya", "contents": "İçindekiler",
    "backlinks": "Geri bağlantılar", "outlinks": "Giden bağlantılar", "mentions": "Bahsetmeler",
    "remove": "Çöpe taşı", "restore": "Geri yükle", "purge-note": "Sil",
    "select-note": "Bir not seçin.", "drop-hint": "Dosyaları buraya bırakın",
    "map-import": "Klasör seç", "examples": "Örnek notlar",
    "graph-search-ph": "Düğüm bul…", "focus": "Bağlantı derinliği", "labels": "Etiketler",
    "living-toggle": "Hareket", "path-btn": "Yol", "manual-graph": "Manuel",
    "relayout": "Otomatik düzen", "fit": "Sığdır", "all-topics": "Tüm konular",
    "m-onboarding": "Meslek çalışma alanları…", "m-bibtex": "BibTeX içe aktar…",
    "m-clipper": "Web Clipper…", "m-docx": "Notu dışa aktar (.docx)",
    "m-epub": "Notu dışa aktar (.epub)", "m-folder": "Klasör içe aktar",
    "m-import": "Dosya içe aktar (.md / .txt)", "m-md-zip": "Markdown ZIP içe aktar",
    "m-web-zip": "Web Export ZIP içe aktar", "m-props": "Eski özellikleri aktar",
    "m-enc-exp": "Şifreli ZIP gönder…", "m-enc-imp": "Şifreli hesap ZIP al…",
    "m-exp-md": "Markdown dışa aktar (.zip)", "m-exp-port": "Taşınabilir kasa (.zip)",
    "m-exp-brain": "AI Brain dışa aktar (.json)", "m-backup": "Şifreli yedek (.xotira)",
    "db-table": "Tablo", "db-kanban": "Kanban", "db-gantt": "Zaman çizelgesi",
    "db-tasks": "Görevler", "db-gallery": "Galeri", "db-calendar": "Takvim", "db-roadmaps": "Yol haritaları",
    "timer-title": "Odak Zamanlayıcı", "timer-start": "Başlat", "timer-pause": "Duraklat",
    "timer-reset": "Sıfırla", "timer-ready": "Hazır", "timer-running": "Odaklanıyor…",
    "timer-paused": "Duraklatıldı", "timer-done": "Oturum tamamlandı!", "timer-custom": "Dakika",
    "timer-set": "Ayarla", "timer-p25": "Odak 25d", "timer-p50": "Derin 50d",
    "timer-p5": "Mola 5d", "timer-p15": "Uzun 15d",
    "fc-title": "Bilgi Kartları", "fc-tab-study": "Çalış", "fc-tab-manage": "Kartları yönet",
    "fc-new-q": "Soru (ön yüz)", "fc-new-a": "Cevap (arka yüz)", "fc-add": "+ Kart ekle",
    "fc-save": "Kaydet", "fc-cancel": "İptal", "fc-edit": "Düzenle", "fc-delete": "Sil",
    "fc-show": "Cevabı göster", "fc-empty": "Henüz kart yok. «Kartları yönet» sekmesinden yeni kart ekleyin!",
    "fc-custom": "Özel", "fc-from-note": "Not", "fc-again": "Tekrar", "fc-hard": "Zor",
    "fc-good": "İyi", "fc-easy": "Kolay", "fc-click-hint": "Cevap için karta tıklayın veya Space",
    "fc-done-title": "Oturum tamamlandı!", "fc-done-sub": "tekrar kaydedildi.",
    "fc-close": "Kapat", "fc-restart": "Tekrar çalış",
    "gate-pw": "Parola", "gate-pw-confirm": "Parolayı onayla",
    "file-tab-close": "Dosya sekmesini kapat", "dlg-close": "Kapat", "dlg-cancel": "İptal", "dlg-create": "Oluştur",
    "dlg-new-note": "Yeni not", "dlg-templates": "Şablonlar", "dlg-a11y": "Okuma ve erişilebilirlik",
    "dlg-share": "Herkese açık not bağlantısı", "dlg-search": "Kasada ara",
  },
  es: {
    "gate-stats-title": "Un paso antes de empezar", "gate-stats-text": "Esta versión de prueba de Memory map comparte estadísticas de uso anónimas para encontrar y corregir problemas. Tus notas, títulos, archivos, contraseña y dirección IP nunca se envían.", "gate-stats-agree": "Acepto, continuar", "gate-stats-quit": "Bloquear y cerrar", "fb-open": "Enviar comentarios", "fb-title": "Informa de un problema o propón una idea", "fb-kind": "Tipo", "fb-bug": "Problema", "fb-idea": "Idea", "fb-other": "Otro", "fb-message": "Tu mensaje", "fb-contact": "Contacto (opcional, solo si quieres respuesta)", "fb-note": "Solo se envía lo que escribas aquí, junto con la versión de la app y la plataforma. Tus notas nunca se adjuntan.", "fb-send": "Enviar", "fb-cancel": "Cancelar", "fb-thanks": "¡Gracias! Tu mensaje fue enviado.",
    "stats-title": "Ayuda a mejorar Memory map", "stats-text": "Comparte estadísticas de uso anónimas: qué funciones se usan y cuántas notas tienes (como rango). Nunca se envían tus notas, títulos, archivos, contraseña ni dirección IP. Puedes desactivarlo cuando quieras.", "stats-yes": "Compartir estadísticas anónimas", "stats-no": "No, gracias", "stats-preview": "Ver exactamente qué se envía", "stats-on": "Estadísticas de uso: activadas (desactivar)", "stats-off": "Estadísticas de uso: desactivadas (activar)",
    "nav-home": "Inicio", "home-new": "Nueva nota", "home-today": "Nota de hoy", "home-template": "Desde plantilla", "home-import": "Importar notas", "home-recent": "Editadas recientemente", "home-due": "Vencen pronto", "home-start": "Primeros pasos", "home-step-note": "Escribe tu primera nota", "home-step-link": "Enlaza dos notas con [[dobles corchetes]]", "home-step-backup": "Guarda una copia de seguridad cifrada", "home-dismiss": "Ocultar", "home-empty": "Todavía no hay nada.", "home-welcome": "Tus notas están cifradas en este dispositivo.", "home-pw-warning": "Guarda tu contraseña en un lugar seguro. Después de crear la bóveda, genera una clave de recuperación de un solo uso por si la olvidas.", "home-samples": "Añadir notas de ejemplo", "home-open-graph": "Abrir el grafo 3D", "home-overdue": "vencida", "greet-morning": "Buenos días", "greet-day": "Buenas tardes", "greet-evening": "Buenas noches",
    "nav-map": "Grafo 3D", "nav-mind": "Mapa mental", "nav-db": "Bases de datos",
    "nav-calendar": "Calendario", "nav-roadmaps": "Hojas de ruta", "daily-note": "Nota diaria",
    "study-vault": "Tarjetas", "open-templates": "Plantillas", "show-files": "Archivos",
    "tab-map": "Grafo", "tab-mind": "Mapa mental", "tab-db": "Bases",
    "share-note": "Compartir", "study-note": "Estudiar", "note-history": "Historial",
    "draw-note": "Dibujo", "voice-note": "Voz", "trash": "Papelera", "lock": "Bloquear",
    "list-heading": "Notas", "search-ph": "Filtrar…", "cmd-search": "Buscar",
    "favorites": "Favoritos", "import-btn": "Importar", "empty-trash": "Vaciar",
    "add-file": "+ Añadir archivo", "find-file-ph": "Buscar archivo…",
    "note-attachments": "Adjuntos", "note-mind-new": "+ Mapa mental", "word-goal": "Meta",
    "cycle-cover": "Portada", "prop-status-lbl": "Estado", "prop-reminder-lbl": "Recordar",
    "prop-tags-lbl": "Etiquetas", "prop-type-lbl": "Tipo de nota", "note-relations": "Relaciones",
    "tags-ph": "Etiquetas separadas por comas…", "title-ph": "Sin título",
    "details": "Detalles", "add-file-inline": "+ Archivo", "contents": "Contenido",
    "backlinks": "Enlaces entrantes", "outlinks": "Enlaces salientes", "mentions": "Menciones",
    "remove": "Mover a papelera", "restore": "Restaurar", "purge-note": "Eliminar",
    "select-note": "Selecciona una nota.", "drop-hint": "Suelta archivos aquí",
    "map-import": "Elegir carpeta", "examples": "Notas de ejemplo",
    "graph-search-ph": "Buscar nodo…", "focus": "Profundidad", "labels": "Etiquetas",
    "living-toggle": "Movimiento", "path-btn": "Ruta", "manual-graph": "Manual",
    "relayout": "Auto-organizar", "fit": "Ajustar", "all-topics": "Todos los temas",
    "m-onboarding": "Espacios profesionales…", "m-bibtex": "Importar BibTeX…",
    "m-clipper": "Web Clipper…", "m-docx": "Exportar nota (.docx)",
    "m-epub": "Exportar nota (.epub)", "m-folder": "Importar carpeta",
    "m-import": "Importar archivo (.md / .txt)", "m-md-zip": "Importar Markdown ZIP",
    "m-web-zip": "Importar Web ZIP", "m-props": "Importar propiedades antiguas",
    "m-enc-exp": "Enviar ZIP cifrado…", "m-enc-imp": "Importar ZIP cifrado…",
    "m-exp-md": "Exportar Markdown (.zip)", "m-exp-port": "Bóveda portátil (.zip)",
    "m-exp-brain": "Exportar AI Brain (.json)", "m-backup": "Copia cifrada (.xotira)",
    "db-table": "Tabla", "db-kanban": "Kanban", "db-gantt": "Línea de tiempo",
    "db-tasks": "Tareas", "db-gallery": "Galería", "db-calendar": "Calendario", "db-roadmaps": "Hojas de ruta",
    "timer-title": "Temporizador", "timer-start": "Iniciar", "timer-pause": "Pausar",
    "timer-reset": "Reiniciar", "timer-ready": "Listo", "timer-running": "Enfocado…",
    "timer-paused": "Pausado", "timer-done": "¡Sesión completada!", "timer-custom": "Minutos",
    "timer-set": "Fijar", "timer-p25": "Enfoque 25m", "timer-p50": "Profundo 50m",
    "timer-p5": "Pausa 5m", "timer-p15": "Larga 15m",
    "fc-title": "Tarjetas", "fc-tab-study": "Estudiar", "fc-tab-manage": "Gestionar",
    "fc-new-q": "Pregunta (frente)", "fc-new-a": "Respuesta (dorso)", "fc-add": "+ Añadir tarjeta",
    "fc-save": "Guardar", "fc-cancel": "Cancelar", "fc-edit": "Editar", "fc-delete": "Eliminar",
    "fc-show": "Mostrar respuesta", "fc-empty": "Sin tarjetas aún. ¡Crea una en Gestionar!",
    "fc-custom": "Propia", "fc-from-note": "Nota", "fc-again": "Otra vez", "fc-hard": "Difícil",
    "fc-good": "Bien", "fc-easy": "Fácil", "fc-click-hint": "Haz clic o pulsa Espacio para ver la respuesta",
    "fc-done-title": "¡Sesión completada!", "fc-done-sub": "repasos guardados.",
    "fc-close": "Cerrar", "fc-restart": "Estudiar de nuevo",
    "gate-pw": "Contraseña", "gate-pw-confirm": "Confirmar contraseña",
    "file-tab-close": "Cerrar pestaña de archivo", "dlg-close": "Cerrar", "dlg-cancel": "Cancelar", "dlg-create": "Crear",
    "dlg-new-note": "Nueva nota", "dlg-templates": "Plantillas", "dlg-a11y": "Accesibilidad y lectura",
    "dlg-share": "Enlace público", "dlg-search": "Buscar en la bóveda",
  },
  ar: {
    "gate-stats-title": "خطوة واحدة قبل البدء", "gate-stats-text": "تشارك هذه النسخة التجريبية من Memory map إحصاءات استخدام مجهولة لاكتشاف المشكلات وإصلاحها. لا تُرسل أبدًا ملاحظاتك أو عناوينها أو ملفاتك أو كلمة المرور أو عنوان IP.", "gate-stats-agree": "أوافق، متابعة", "gate-stats-quit": "قفل وإغلاق", "fb-open": "إرسال ملاحظات", "fb-title": "أبلغ عن مشكلة أو اقترح فكرة", "fb-kind": "النوع", "fb-bug": "مشكلة", "fb-idea": "فكرة", "fb-other": "أخرى", "fb-message": "رسالتك", "fb-contact": "التواصل (اختياري، إذا أردت ردًا)", "fb-note": "يُرسل فقط ما تكتبه هنا مع إصدار التطبيق والمنصة. لا تُرفق ملاحظاتك أبدًا.", "fb-send": "إرسال", "fb-cancel": "إلغاء", "fb-thanks": "شكرًا! تم إرسال رسالتك.",
    "stats-title": "ساعد في تحسين Memory map", "stats-text": "شارك إحصاءات استخدام مجهولة: أي الميزات تُستخدم وكم عدد ملاحظاتك (كنطاق). لا تُرسل أبدًا ملاحظاتك أو عناوينها أو ملفاتك أو كلمة المرور أو عنوان IP. يمكنك إيقاف ذلك في أي وقت.", "stats-yes": "مشاركة إحصاءات مجهولة", "stats-no": "لا، شكرًا", "stats-preview": "اطّلع على ما يُرسل بالضبط", "stats-on": "إحصاءات الاستخدام: مفعّلة (إيقاف)", "stats-off": "إحصاءات الاستخدام: متوقفة (تفعيل)",
    "nav-home": "الرئيسية", "home-new": "ملاحظة جديدة", "home-today": "ملاحظة اليوم", "home-template": "من قالب", "home-import": "استيراد الملاحظات", "home-recent": "المعدّلة مؤخرًا", "home-due": "مستحقة قريبًا", "home-start": "البدء", "home-step-note": "اكتب ملاحظتك الأولى", "home-step-link": "اربط ملاحظتين باستخدام [[أقواس مزدوجة]]", "home-step-backup": "احفظ نسخة احتياطية مشفّرة", "home-dismiss": "إخفاء", "home-empty": "لا يوجد شيء بعد.", "home-welcome": "ملاحظاتك مشفّرة على هذا الجهاز.", "home-pw-warning": "احتفظ بكلمة المرور في مكان آمن. بعد إنشاء الخزنة، أنشئ مفتاح استرداد لمرة واحدة لاستخدامه إذا نسيت كلمة المرور.", "home-samples": "إضافة ملاحظات نموذجية", "home-open-graph": "فتح الرسم البياني ثلاثي الأبعاد", "home-overdue": "متأخرة", "greet-morning": "صباح الخير", "greet-day": "طاب يومك", "greet-evening": "مساء الخير",
    "nav-map": "الخريطة ثلاثية الأبعاد", "nav-mind": "خريطة ذهنية", "nav-db": "قواعد البيانات",
    "nav-calendar": "التقويم", "nav-roadmaps": "خارطة الطريق", "daily-note": "ملاحظة يومية",
    "study-vault": "بطاقات المراجعة", "open-templates": "القوالب", "show-files": "الملفات",
    "tab-map": "الخريطة", "tab-mind": "ذهنية", "tab-db": "القواعد",
    "share-note": "مشاركة", "study-note": "مراجعة", "note-history": "السجل",
    "draw-note": "رسم", "voice-note": "صوت", "trash": "المهملات", "lock": "قفل",
    "list-heading": "الملاحظات", "search-ph": "تصفية…", "cmd-search": "بحث",
    "favorites": "المفضلة", "import-btn": "استيراد", "empty-trash": "تفريغ",
    "add-file": "+ إضافة ملف", "find-file-ph": "ابحث عن ملف…",
    "note-attachments": "المرفقات", "note-mind-new": "+ خريطة ذهنية", "word-goal": "الهدف",
    "cycle-cover": "غلاف", "prop-status-lbl": "الحالة", "prop-reminder-lbl": "تذكير",
    "prop-tags-lbl": "الوسوم", "prop-type-lbl": "نوع الملاحظة", "note-relations": "العلاقات",
    "tags-ph": "أضف وسوماً مفصولة بفاصلة…", "title-ph": "بدون عنوان",
    "details": "التفاصيل", "add-file-inline": "+ ملف", "contents": "المحتويات",
    "backlinks": "الروابط الخلفية", "outlinks": "الروابط الصادرة", "mentions": "الإشارات",
    "remove": "نقل للمهملات", "restore": "استعادة", "purge-note": "حذف",
    "select-note": "اختر ملاحظة.", "drop-hint": "أسقط الملفات هنا",
    "map-import": "اختر مجلداً", "examples": "ملاحظات تجريبية",
    "graph-search-ph": "بحث عن عقدة…", "focus": "عمق الروابط", "labels": "التسميات",
    "living-toggle": "الحركة", "path-btn": "المسار", "manual-graph": "يدوي",
    "relayout": "ترتيب تلقائي", "fit": "ملاءمة", "all-topics": "كل المواضيع",
    "m-onboarding": "مساحات عمل المهن…", "m-bibtex": "استيراد BibTeX…",
    "m-clipper": "قصاصات الويب…", "m-docx": "تصدير الملاحظة (.docx)",
    "m-epub": "تصدير الملاحظة (.epub)", "m-folder": "استيراد مجلد",
    "m-import": "استيراد ملف (.md / .txt)", "m-md-zip": "استيراد Markdown ZIP",
    "m-web-zip": "استيراد Web ZIP", "m-props": "استيراد الخصائص القديمة",
    "m-enc-exp": "إرسال ZIP مشفر…", "m-enc-imp": "استيراد ZIP مشفر…",
    "m-exp-md": "تصدير Markdown (.zip)", "m-exp-port": "تصدير الخزنة (.zip)",
    "m-exp-brain": "تصدير AI Brain (.json)", "m-backup": "نسخة احتياطية مشفرة (.xotira)",
    "db-table": "جدول", "db-kanban": "كانبان", "db-gantt": "الجدول الزمني",
    "db-tasks": "المهام", "db-gallery": "المعرض", "db-calendar": "التقويم", "db-roadmaps": "خارطة الطريق",
    "timer-title": "مؤقت التركيز", "timer-start": "بدء", "timer-pause": "إيقاف مؤقت",
    "timer-reset": "إعادة ضبط", "timer-ready": "جاهز", "timer-running": "جاري التركيز…",
    "timer-paused": "متوقف مؤقتاً", "timer-done": "انتهت الجلسة!", "timer-custom": "دقائق",
    "timer-set": "تعيين", "timer-p25": "تركيز 25د", "timer-p50": "عميق 50د",
    "timer-p5": "استراحة 5د", "timer-p15": "طويلة 15د",
    "fc-title": "بطاقات المراجعة", "fc-tab-study": "مراجعة", "fc-tab-manage": "إدارة البطاقات",
    "fc-new-q": "السؤال (الأمام)", "fc-new-a": "الإجابة (الخلف)", "fc-add": "+ إضافة بطاقة",
    "fc-save": "حفظ", "fc-cancel": "إلغاء", "fc-edit": "تعديل", "fc-delete": "حذف",
    "fc-show": "إظهار الإجابة", "fc-empty": "لا توجد بطاقات بعد. أضف أول بطاقة في إدارة البطاقات!",
    "fc-custom": "مخصصة", "fc-from-note": "ملاحظة", "fc-again": "مجدداً", "fc-hard": "صعب",
    "fc-good": "جيد", "fc-easy": "سهل", "fc-click-hint": "انقر أو اضغط Space لإظهار الإجابة",
    "fc-done-title": "انتهت الجلسة!", "fc-done-sub": "مراجعات تم حفظها.",
    "fc-close": "إغلاق", "fc-restart": "مراجعة مجدداً",
    "gate-pw": "كلمة المرور", "gate-pw-confirm": "تأكيد كلمة المرور",
    "file-tab-close": "إغلاق تبويب الملف", "dlg-close": "إغلاق", "dlg-cancel": "إلغاء", "dlg-create": "إنشاء",
    "dlg-new-note": "ملاحظة جديدة", "dlg-templates": "القوالب", "dlg-a11y": "القراءة وإمكانية الوصول",
    "dlg-share": "رابط الملاحظة العام", "dlg-search": "البحث في الخزنة",
  },
};

Object.assign(DICT.en, {
  "update-available": "Update available", "update-download": "View release",
  "tour-start": "Guided tour", "tour-skip": "Skip", "tour-prev": "Back", "tour-next": "Next", "tour-done": "Done",
  "fb-capture": "Attach screenshot", "fb-shot-remove": "Remove screenshot",
  "fb-image-error": "Choose a PNG, JPEG or WebP image up to 1 MB.",
  "fb-note": "Your message and optional screenshot are sent with your app version and platform.",
  "db-view-all": "All notes", "db-view-overdue": "Overdue", "db-view-tasks": "My tasks", "db-view-active": "In progress",
  "db-saved-views": "Saved views", "db-view-name-ph": "View name", "db-save-view": "Save view",
  "db-group-label": "Group by", "db-group-none": "No grouping", "db-group-status": "Group by status",
  "db-group-priority": "Group by priority", "db-group-type": "Group by type", "db-group-folder": "Group by folder",
  "db-group-tag": "Group by tag", "db-filter-label": "Filter notes", "db-filter-any": "Any status",
  "db-filter-overdue": "Overdue", "db-filter-due-soon": "Due in 7 days", "db-filter-high": "High priority",
  "db-filter-doing": "In progress", "db-filter-favorites": "Favorites",
  "ai-menu": "AI providers", "ai-info": "Keys stay encrypted in this vault. A connection check sends only the API key to the chosen provider and reads its model list.",
  "ai-provider": "Provider", "ai-workspace": "Alibaba Model Studio workspace ID", "ai-region": "Region", "ai-key": "API key",
  "ai-remove": "Remove key", "ai-check": "Test connection", "ai-save": "Save key", "ai-configured": "Key saved.", "ai-unconfigured": "No key saved.",
  "ai-working": "Working…", "ai-connected": "Connection verified. Models listed: {count}.",
  "backup-status": "Backup", "backup-reminder": "Your last encrypted backup was {days} days ago.",
  "graph-orphans": "Unlinked notes", "graph-suggestions": "Suggested links", "graph-link-note": "Link",
  "graph-shared": "Shared tags or terms: {items}",
});

Object.assign(DICT.uz, {
  "update-available": "Yangilanish bor", "update-download": "Versiyani ko‘rish",
  "tour-start": "Qisqa yo‘riqnoma", "tour-skip": "O‘tkazib yuborish", "tour-prev": "Orqaga", "tour-next": "Keyingisi", "tour-done": "Tayyor",
  "tour-step1-title": "Qayd yarating", "tour-step1-body": "Home sahifasidan «Yangi qayd»ni bosing.",
  "tour-step2-title": "Qaydlarni [[ orqali bog‘lang", "tour-step2-body": "Qayd ichida [[ ni yozing va kerakli qaydni tanlang.",
  "tour-step3-title": "/ menyusini oching", "tour-step3-body": "Yangi qatorda / ni yozib, sarlavha, vazifa ro‘yxati, jadval yoki kod blokini kiriting.",
  "tour-step4-title": "3D grafni oching", "tour-step4-body": "Bog‘langan qaydlar, mavzular va qaydlar orasidagi eng qisqa yo‘lni ko‘ring.",
  "fb-capture": "Skrinshot biriktirish", "fb-shot-remove": "Skrinshotni olib tashlash",
  "fb-image-error": "Hajmi 1 MB gacha bo‘lgan PNG, JPEG yoki WebP rasmni tanlang.",
  "fb-note": "Xabaringiz va tanlagan skrinshotingiz ilova versiyasi va platforma bilan yuboriladi.",
  "db-view-all": "Barcha qaydlar", "db-view-overdue": "Muddati o‘tgan", "db-view-tasks": "Vazifalarim", "db-view-active": "Jarayonda",
  "db-saved-views": "Saqlangan ko‘rinishlar", "db-view-name-ph": "Ko‘rinish nomi", "db-save-view": "Ko‘rinishni saqlash",
  "db-group-label": "Guruhlash", "db-group-none": "Guruhlamaslik", "db-group-status": "Holat bo‘yicha",
  "db-group-priority": "Ustuvorlik bo‘yicha", "db-group-type": "Tur bo‘yicha", "db-group-folder": "Papka bo‘yicha",
  "db-group-tag": "Teg bo‘yicha", "db-filter-label": "Qaydlarni filtrlash", "db-filter-any": "Barcha holatlar",
  "db-filter-overdue": "Muddati o‘tgan", "db-filter-due-soon": "Keyingi 7 kun", "db-filter-high": "Yuqori ustuvorlik",
  "db-filter-doing": "Jarayonda", "db-filter-favorites": "Saralanganlar",
  "ai-menu": "AI provayderlari", "ai-info": "Kalit omborda shifrlab saqlanadi. Ulanishni tekshirishda tanlangan provayderga faqat API kaliti yuboriladi va modellar ro‘yxati olinadi.",
  "ai-provider": "Provayder", "ai-workspace": "Alibaba Model Studio ish maydoni ID raqami", "ai-region": "Hudud", "ai-key": "API kaliti",
  "ai-remove": "Kalitni olib tashlash", "ai-check": "Ulanishni tekshirish", "ai-save": "Kalitni saqlash",
  "ai-configured": "Kalit saqlangan.", "ai-unconfigured": "Kalit kiritilmagan.", "ai-working": "Kuting…",
  "ai-connected": "Ulanish tasdiqlandi. Topilgan modellar soni {count} ta.",
  "backup-status": "Zaxira", "backup-reminder": "Oxirgi shifrlangan zaxirangiz {days} kun oldin olingan.",
  "graph-orphans": "Bog‘lanmagan qaydlar", "graph-suggestions": "Bog‘lash takliflari", "graph-link-note": "Bog‘lash",
  "graph-shared": "Umumiy teg yoki atamalar — {items}",
});

Object.assign(DICT.en, {
  "spell-check": "English and Uzbek spelling", "profile-settings": "Settings", "profile-account": "Account", "profile-security": "Security", "profile-usage": "Owner statistics", "profile-data": "Import & export", "profile-updates": "Updates",
});

Object.assign(DICT.uz, {
  "spell-check": "Inglizcha va o‘zbekcha imlo", "profile-settings": "Sozlamalar", "profile-account": "Hisob", "profile-security": "Xavfsizlik", "profile-usage": "Egasi statistikasi", "profile-data": "Import va eksport", "profile-updates": "Yangilanishlar",
});

Object.assign(DICT.ru, {
  "spell-check": "Английская и узбекская орфография", "profile-settings": "Настройки", "profile-account": "Аккаунт", "profile-security": "Безопасность", "profile-usage": "Статистика владельца", "profile-data": "Импорт и экспорт", "profile-updates": "Обновления",
});

Object.assign(DICT.tr, {
  "spell-check": "İngilizce ve Özbekçe yazım denetimi", "profile-settings": "Ayarlar", "profile-account": "Hesap", "profile-security": "Güvenlik", "profile-usage": "Sahip istatistikleri", "profile-data": "İçe ve dışa aktar", "profile-updates": "Güncellemeler",
});

Object.assign(DICT.es, {
  "spell-check": "Ortografía inglesa y uzbeka", "profile-settings": "Ajustes", "profile-account": "Cuenta", "profile-security": "Seguridad", "profile-usage": "Estadísticas del propietario", "profile-data": "Importar y exportar", "profile-updates": "Actualizaciones",
});

Object.assign(DICT.ar, {
  "spell-check": "التدقيق الإملائي للإنجليزية والأوزبكية", "profile-settings": "الإعدادات", "profile-account": "الحساب", "profile-security": "الأمان", "profile-usage": "إحصاءات المالك", "profile-data": "الاستيراد والتصدير", "profile-updates": "التحديثات",
});

DICT.ru["fb-note"] = "Сообщение и выбранный снимок экрана отправляются вместе с версией приложения и платформой.";
DICT.tr["fb-note"] = "Mesajınız ve seçtiğiniz ekran görüntüsü uygulama sürümü ve platformla birlikte gönderilir.";
DICT.es["fb-note"] = "Tu mensaje y la captura opcional se envían junto con la versión de la app y la plataforma.";
DICT.ar["fb-note"] = "تُرسل رسالتك ولقطة الشاشة الاختيارية مع إصدار التطبيق والمنصة.";

Object.assign(DICT.en, {
  "markup-open": "Annotate", "markup-ink": "Pen", "markup-highlight": "Highlighter", "markup-text": "Text",
  "markup-eraser": "Eraser", "markup-color": "Annotation color", "markup-size": "Annotation size",
  "markup-text-input": "Text to place on the page", "markup-text-prompt": "Type text, then tap where it belongs.",
  "markup-undo": "Undo", "markup-redo": "Redo", "markup-save": "Save marks", "markup-saved": "Annotations saved",
  "markup-unsaved": "Unsaved annotations", "markup-saving": "Saving annotations…",
  "markup-reload": "Reload annotations", "markup-discard": "Discard your unsaved annotations and reload?",
  "markup-limit": "This page has reached its annotation limit.", "markup-layer": "Annotation layer",
});
Object.assign(DICT.uz, {
  "markup-open": "Ustiga yozish", "markup-ink": "Qalam", "markup-highlight": "Marker", "markup-text": "Matn",
  "markup-eraser": "O‘chirg‘ich", "markup-color": "Chizma yoki matn rangi", "markup-size": "Chizma yoki matn o‘lchami",
  "markup-text-input": "Sahifaga qo‘yiladigan matn", "markup-text-prompt": "Matnni yozing va sahifadagi joyini bosing.",
  "markup-undo": "Bekor qilish", "markup-redo": "Qayta bajarish", "markup-save": "Belgilarni saqlash", "markup-saved": "Belgilar saqlandi",
  "markup-unsaved": "Saqlanmagan belgilar bor", "markup-saving": "Belgilar saqlanmoqda…",
  "markup-reload": "Belgilarni qayta yuklash", "markup-discard": "Saqlanmagan belgilarni tashlab, qayta yuklaysizmi?",
  "markup-limit": "Sahifadagi belgilar soni chegaraga yetdi.", "markup-layer": "Chizma va matn qatlami",
});

Object.assign(DICT.en, {
  "ai-title": "AI assistant",
  "ai-select": "AI",
  "ai-close": "Close",
  "ai-chat": "Chat",
  "ai-review": "Review proposals",
  "ai-settings-title": "AI settings",
  "ai-audit": "Activity",
  "ai-not_connected": "AI is not connected yet. Open AI settings.",
  "ai-action": "Action",
  "ai-act-rewrite": "Rewrite",
  "ai-act-summarize": "Summarize",
  "ai-act-translate": "Translate",
  "ai-act-grammar": "Fix grammar",
  "ai-act-shorter": "Make shorter",
  "ai-act-wizard": "Build me a system",
  "ai-prompt": "What would you like to do?",
  "ai-linked": "Include linked notes for this request",
  "ai-search-label": "Include local matches for these words (optional)",
  "ai-preview-button": "Preview request",
  "ai-preview-heading": "What will be sent?",
  "ai-send": "Confirm and send",
  "ai-stop": "Stop",
  "ai-copy": "Copy response",
  "ai-coming": "Available when AI is connected",
  "ai-auto-tags": "Auto-tagging suggestions",
  "ai-semantic": "Semantic search",
  "ai-meeting": "Meeting notes summary",
  "ai-dev-info": "Developer mode enables the offline Mock provider.",
  "ai-enabled": "Enable AI",
  "ai-model": "Model name",
  "ai-url": "Base URL (optional)",
  "ai-privacy-rules": "Password-protected and excluded notes always stay out of AI context.",
  "ai-never": "Never include this note in AI",
  "ai-linked-default": "Check linked notes by default in the preview",
  "ai-request-cap": "Per-request character limit",
  "ai-monthly-cap": "Monthly token allowance",
  "ai-usage": "Monthly estimate: {used} of {cap} tokens",
  "ai-share-counts": "Allow sharing AI counts with opted-in statistics",
  "ai-save-settings": "Save settings",
  "ai-audit-info": "Local activity includes dates, event names and token counts.",
  "ai-clear-audit": "Clear activity",
  "ai-mock": "Mock (offline test)",
  "ai-none": "None",
  "ai-cloud": "Cloud adapter",
  "ai-local": "Local model",
  "ai-key-stored": "A key is saved on this device.",
  "ai-size": "{chars} characters, approximately {tokens} tokens",
  "ai-running": "AI is responding…",
  "ai-cancelled": "Request stopped.",
  "ai-rate_limited": "Rate limit reached. Try again later.",
  "ai-timeout": "The request timed out.",
  "ai-invalid_tool": "The provider returned an invalid tool call.",
  "ai-output_limit": "The response exceeded its size limit.",
  "ai-provider_error": "The AI request could not be completed.",
  "ai-monthly_limit": "The monthly AI allowance has been reached.",
  "ai-diff": "View changes",
  "ai-before": "Before",
  "ai-after": "After",
  "ai-new-note": "New note",
  "ai-proposal-pending": "Pending",
  "ai-proposal-approved": "Approved",
  "ai-proposal-rejected": "Rejected",
  "ai-proposal-expired": "Expired",
  "ai-reject": "Reject",
  "ai-approve": "Approve",
  "ai-undo": "Undo change",
  "ai-result-undo": "Change undone.",
  "ai-result-approve": "Proposal applied.",
  "ai-result-reject": "Proposal rejected.",
  "ai-no-proposals": "No proposals yet.",
  "ai-batch": "Select new-note proposals after reviewing their changes below.",
  "ai-approve-batch": "Approve selected",
  "ai-no-audit": "No AI activity yet.",
  "ai-settings-saved": "Settings saved.",
  "ai-mock-ok": "The offline Mock provider is ready.",
  "ai-cut-private_current": "The current note was excluded.",
  "ai-cut-current_trimmed": "The current note was shortened.",
  "ai-cut-linked_trimmed": "Linked note text was shortened.",
  "ai-cut-search_trimmed": "A search result was shortened.",
  "ai-cut-current_limit": "The current note did not fit.",
  "ai-cut-linked_limit": "Some linked notes were left out.",
  "ai-cut-search_limit": "Some search results were left out."
});
Object.assign(DICT.uz, {
  "ai-title": "AI yordamchi",
  "ai-select": "AI",
  "ai-close": "Yopish",
  "ai-chat": "Suhbat",
  "ai-review": "Takliflarni ko‘rish",
  "ai-settings-title": "AI sozlamalari",
  "ai-audit": "Faoliyat",
  "ai-not_connected": "AI hali ulanmagan. Sozlamalarni oching.",
  "ai-action": "Amal",
  "ai-act-rewrite": "Qayta yozish",
  "ai-act-summarize": "Qisqacha bayon qilish",
  "ai-act-translate": "Tarjima qilish",
  "ai-act-grammar": "Grammatikani tuzatish",
  "ai-act-shorter": "Qisqartirish",
  "ai-act-wizard": "Tizim tuzish",
  "ai-prompt": "Nima qilmoqchisiz?",
  "ai-linked": "Bu so‘rovga bog‘langan qaydlarni qo‘shish",
  "ai-search-label": "Lokal qidiruv natijalarini qo‘shish (ixtiyoriy)",
  "ai-preview-button": "So‘rovni ko‘rib chiqish",
  "ai-preview-heading": "Nima yuboriladi?",
  "ai-send": "Tasdiqlash va yuborish",
  "ai-stop": "To‘xtatish",
  "ai-copy": "Javobni nusxalash",
  "ai-coming": "AI ulanganda ishlaydi",
  "ai-auto-tags": "Avtomatik teg takliflari",
  "ai-semantic": "Ma’no bo‘yicha qidiruv",
  "ai-meeting": "Uchrashuv qaydlari xulosasi",
  "ai-dev-info": "Dasturchi rejimi lokal Mock provayderini yoqadi.",
  "ai-enabled": "AI’ni yoqish",
  "ai-model": "Model nomi",
  "ai-url": "Asosiy URL (ixtiyoriy)",
  "ai-privacy-rules": "Parolli va maxfiy belgilangan qaydlar AI kontekstiga kiritilmaydi.",
  "ai-never": "Bu qaydni AI’ga hech qachon qo‘shmaslik",
  "ai-linked-default": "Ko‘rib chiqishda bog‘langan qaydlar belgisini oldindan qo‘yish",
  "ai-request-cap": "Har bir so‘rovda belgilar chegarasi",
  "ai-monthly-cap": "Oylik token limiti",
  "ai-usage": "Oylik hisob: {cap} tokendan {used} ishlatildi",
  "ai-share-counts": "Statistikaga rozilik bo‘lsa, AI amallari sonini ham yuborish",
  "ai-save-settings": "Sozlamalarni saqlash",
  "ai-audit-info": "Lokal faoliyatda sana, amal nomi va token soni saqlanadi.",
  "ai-clear-audit": "Faoliyat tarixini tozalash",
  "ai-mock": "Mock (lokal sinov)",
  "ai-none": "Ulanmagan",
  "ai-cloud": "Bulut adapteri",
  "ai-local": "Lokal model",
  "ai-key-stored": "Kalit shu qurilmada saqlangan.",
  "ai-size": "{chars} ta belgi, taxminan {tokens} token",
  "ai-running": "AI javob beryapti…",
  "ai-cancelled": "So‘rov to‘xtatildi.",
  "ai-rate_limited": "So‘rovlar chegarasiga yetildi. Keyinroq urinib ko‘ring.",
  "ai-timeout": "So‘rov vaqti tugadi.",
  "ai-invalid_tool": "Provayder yaroqsiz amal taklif qildi.",
  "ai-output_limit": "Javob hajmi chegaradan oshdi.",
  "ai-provider_error": "AI so‘rovini yakunlab bo‘lmadi.",
  "ai-monthly_limit": "Oylik AI limitiga yetildi.",
  "ai-diff": "O‘zgarishlarni ko‘rish",
  "ai-before": "Avval",
  "ai-after": "Keyin",
  "ai-new-note": "Yangi qayd",
  "ai-proposal-pending": "Tasdiq kutilmoqda",
  "ai-proposal-approved": "Tasdiqlangan",
  "ai-proposal-rejected": "Rad etilgan",
  "ai-proposal-expired": "Muddati o‘tgan",
  "ai-reject": "Rad etish",
  "ai-approve": "Tasdiqlash",
  "ai-undo": "O‘zgarishni bekor qilish",
  "ai-result-undo": "O‘zgarish bekor qilindi.",
  "ai-result-approve": "Taklif qo‘llandi.",
  "ai-result-reject": "Taklif rad etildi.",
  "ai-no-proposals": "Hali takliflar yo‘q.",
  "ai-batch": "Pastdagi o‘zgarishlarni ko‘rib, tasdiqlanadigan yangi qaydlarni tanlang.",
  "ai-approve-batch": "Tanlanganlarni tasdiqlash",
  "ai-no-audit": "Hali AI faoliyati yo‘q.",
  "ai-settings-saved": "Sozlamalar saqlandi.",
  "ai-mock-ok": "Lokal Mock provayderi tayyor.",
  "ai-cut-private_current": "Joriy qayd chiqarib tashlandi.",
  "ai-cut-current_trimmed": "Joriy qayd qisqartirildi.",
  "ai-cut-linked_trimmed": "Bog‘langan qayd matni qisqartirildi.",
  "ai-cut-search_trimmed": "Qidiruv natijasi qisqartirildi.",
  "ai-cut-current_limit": "Joriy qayd limitga sig‘madi.",
  "ai-cut-linked_limit": "Ayrim bog‘langan qaydlar chiqarib tashlandi.",
  "ai-cut-search_limit": "Ayrim qidiruv natijalari chiqarib tashlandi."
});
Object.assign(DICT.ru, {
  "ai-title": "ИИ-помощник",
  "ai-select": "ИИ",
  "ai-close": "Закрыть",
  "ai-chat": "Чат",
  "ai-review": "Просмотр предложений",
  "ai-settings-title": "Настройки ИИ",
  "ai-audit": "Активность",
  "ai-not_connected": "ИИ пока не подключён. Откройте настройки.",
  "ai-action": "Действие",
  "ai-act-rewrite": "Переписать",
  "ai-act-summarize": "Суммировать",
  "ai-act-translate": "Перевести",
  "ai-act-grammar": "Исправить грамматику",
  "ai-act-shorter": "Сократить",
  "ai-act-wizard": "Создать систему",
  "ai-prompt": "Что вы хотите сделать?",
  "ai-linked": "Добавить связанные заметки к запросу",
  "ai-search-label": "Добавить результаты локального поиска (необязательно)",
  "ai-preview-button": "Предпросмотр запроса",
  "ai-preview-heading": "Что будет отправлено?",
  "ai-send": "Подтвердить и отправить",
  "ai-stop": "Остановить",
  "ai-copy": "Копировать ответ",
  "ai-coming": "Доступно после подключения ИИ",
  "ai-auto-tags": "Автоматические теги",
  "ai-semantic": "Семантический поиск",
  "ai-meeting": "Сводка по встрече",
  "ai-dev-info": "В режиме разработчика доступен локальный Mock.",
  "ai-enabled": "Включить ИИ",
  "ai-model": "Название модели",
  "ai-url": "Базовый URL (необязательно)",
  "ai-privacy-rules": "Закрытые и исключённые заметки остаются вне контекста ИИ.",
  "ai-never": "Никогда не добавлять эту заметку в ИИ",
  "ai-linked-default": "По умолчанию отмечать связанные заметки в предпросмотре",
  "ai-request-cap": "Лимит символов на запрос",
  "ai-monthly-cap": "Месячный лимит токенов",
  "ai-usage": "Оценка за месяц: {used} из {cap} токенов",
  "ai-share-counts": "Передавать счётчики ИИ при согласии на статистику",
  "ai-save-settings": "Сохранить настройки",
  "ai-audit-info": "Локальная активность содержит даты, события и счётчики токенов.",
  "ai-clear-audit": "Очистить активность",
  "ai-mock": "Mock (офлайн-тест)",
  "ai-none": "Нет",
  "ai-cloud": "Облачный адаптер",
  "ai-local": "Локальная модель",
  "ai-key-stored": "Ключ сохранён на этом устройстве.",
  "ai-size": "{chars} символов, около {tokens} токенов",
  "ai-running": "ИИ отвечает…",
  "ai-cancelled": "Запрос остановлен.",
  "ai-rate_limited": "Достигнут лимит запросов. Повторите позже.",
  "ai-timeout": "Время ожидания истекло.",
  "ai-invalid_tool": "Провайдер вернул недопустимую команду.",
  "ai-output_limit": "Ответ превысил допустимый объём.",
  "ai-provider_error": "Не удалось завершить запрос к ИИ.",
  "ai-monthly_limit": "Исчерпан месячный лимит ИИ.",
  "ai-diff": "Посмотреть изменения",
  "ai-before": "До",
  "ai-after": "После",
  "ai-new-note": "Новая заметка",
  "ai-proposal-pending": "На рассмотрении",
  "ai-proposal-approved": "Одобрено",
  "ai-proposal-rejected": "Отклонено",
  "ai-proposal-expired": "Срок истёк",
  "ai-reject": "Отклонить",
  "ai-approve": "Подтвердить",
  "ai-undo": "Отменить изменение",
  "ai-result-undo": "Изменение отменено.",
  "ai-result-approve": "Предложение применено.",
  "ai-result-reject": "Предложение отклонено.",
  "ai-no-proposals": "Предложений пока нет.",
  "ai-batch": "Просмотрите изменения ниже и выберите новые заметки.",
  "ai-approve-batch": "Подтвердить выбранное",
  "ai-no-audit": "Активности ИИ пока нет.",
  "ai-settings-saved": "Настройки сохранены.",
  "ai-mock-ok": "Локальный Mock готов.",
  "ai-cut-private_current": "Текущая заметка исключена.",
  "ai-cut-current_trimmed": "Текущая заметка сокращена.",
  "ai-cut-linked_trimmed": "Текст связанной заметки сокращён.",
  "ai-cut-search_trimmed": "Результат поиска сокращён.",
  "ai-cut-current_limit": "Текущая заметка не поместилась.",
  "ai-cut-linked_limit": "Часть связанных заметок исключена.",
  "ai-cut-search_limit": "Часть результатов поиска исключена."
});

Object.assign(DICT['en'], {"m-import-zip": "Import ZIP…", "m-notes-zip": "Notes & attachments (.zip)", "m-share-zip": "Share encrypted ZIP…", "m-portable-backup": "Portable backup (.zip)"});
Object.assign(DICT['uz'], {"m-import-zip": "ZIP import qilish…", "m-notes-zip": "Qaydlar va fayllar (.zip)", "m-share-zip": "Shifrlangan ZIP ulashish…", "m-portable-backup": "Ko‘chma zaxira (.zip)"});
Object.assign(DICT['ru'], {"m-import-zip": "Импорт ZIP…", "m-notes-zip": "Заметки и вложения (.zip)", "m-share-zip": "Поделиться защищённым ZIP…", "m-portable-backup": "Переносная копия (.zip)"});
Object.assign(DICT['tr'], {"m-import-zip": "ZIP içe aktar…", "m-notes-zip": "Notlar ve ekler (.zip)", "m-share-zip": "Şifreli ZIP paylaş…", "m-portable-backup": "Taşınabilir yedek (.zip)"});
Object.assign(DICT['es'], {"m-import-zip": "Importar ZIP…", "m-notes-zip": "Notas y archivos (.zip)", "m-share-zip": "Compartir ZIP cifrado…", "m-portable-backup": "Copia portátil (.zip)"});
Object.assign(DICT['ar'], {"m-import-zip": "استيراد ZIP…", "m-notes-zip": "الملاحظات والمرفقات (.zip)", "m-share-zip": "مشاركة ZIP مشفر…", "m-portable-backup": "نسخة احتياطية محمولة (.zip)"});

const ID_MAP = {
  "tab-map": "tab-map",
  "share-note": "share-note", "study-note": "study-note", "note-history": "note-history",
  "draw-note": "draw-note", "voice-note": "voice-note", "trash": "trash", "lock": "lock",
  "empty-trash": "empty-trash", "list-heading": "list-heading",
  "note-mind-new": "note-mind-new", "cycle-cover": "cycle-cover", "note-relations": "note-relations",
  "remove": "remove", "restore": "restore", "purge-note": "purge-note",
  "map-import": "map-import", "examples": "examples", "focus": "focus", "labels": "labels",
  "living-toggle": "living-toggle", "path-btn": "path-btn", "manual-graph": "manual-graph",
  "relayout": "relayout", "fit": "fit",
  "open-onboarding": "m-onboarding", "open-bibtex": "m-bibtex", "open-clipper": "m-clipper",
  "export-note-epub": "m-epub", "menu-folder": "m-folder",
  "import": "m-import", "import-zip": "m-import-zip", "settings-import-zip": "m-import-zip",
  "import-properties": "m-props", "export-encrypted-zip": "m-share-zip",
  "export": "m-notes-zip", "export-portable": "m-portable-backup", "export-brain": "m-exp-brain", "backup": "m-backup",
  "template-heading": "dlg-templates", "a11y-heading": "dlg-a11y", "share-heading": "dlg-share",
  "search-heading": "dlg-search", "create-heading": "dlg-new-note", "timer-heading": "timer-title",
};

const PH_MAP = {
  "search": "search-ph",
  "file-search": "find-file-ph",
  "graph-search": "graph-search-ph",
  "tags": "tags-ph",
  "title": "title-ph",
};

// Literal UI labels for the revised editor, calculator and drawing surfaces.
const REVISION_LABELS = {"uz":{"Home":"Bosh sahifa","Insert":"Kiritish","Draw":"Chizish","Layout":"Joylashuv","Review":"Tekshirish","View":"Ko‘rinish","Editing":"Tahrirlash","Font":"Shrift","Size":"O‘lcham","Default font":"Standart shrift","Mixed sizes":"Turli o‘lchamlar","Default":"Standart","More":"Ko‘proq","Calculator":"Kalkulyator","Scientific":"Ilmiy","Algebra & geometry":"Algebra va geometriya","Scientific, algebra & geometry · Offline":"Ilmiy hisoblar, algebra va geometriya · Oflayn","Basic":"Asosiy","Trigonometry":"Trigonometriya","Statistics":"Statistika","More functions":"Boshqa funksiyalar","Angle":"Burchak","Digits":"Raqamlar","Expression":"Ifoda","Choose a function…":"Funksiyani tanlang…","Quick examples":"Tezkor misollar","Calculation type":"Hisob turi","Length unit (all dimensions use the same unit)":"Uzunlik birligi (barcha o‘lchamlar bir xil birlikda)","Enter values, then Calculate.":"Qiymatlarni kiriting va hisoblang.","Copy calculation":"Hisobni nusxalash","Copy value":"Qiymatni nusxalash","Insert in note":"Qaydga kiritish","Calculation history (this session)":"Hisoblash tarixi (shu sessiya)","Clear history":"Tarixni tozalash","Calculations appear here for this session.":"Shu sessiyadagi hisoblar bu yerda chiqadi.","No unit":"Birliksiz","No result":"Natija yo‘q","Calculated. Numeric results use floating-point precision.":"Hisoblandi. Sonlar suzuvchi nuqta aniqligida.","Value copied.":"Qiymat nusxalandi.","History cleared.":"Tarix tozalandi.","Calculation copied. Paste it in a note to insert a formatted block.":"Hisob nusxalandi. Formatlangan blok uchun qaydga joylang.","Calculation":"Hisob","Algebra":"Algebra","Plane geometry":"Tekislik geometriyasi","Solid geometry":"Fazoviy geometriya","Coordinates & vectors":"Koordinatalar va vektorlar","Conversions":"Birlik almashtirish","Linear equation":"Chiziqli tenglama","Quadratic equation":"Kvadrat tenglama","Two linear equations":"Ikki chiziqli tenglama","Three linear equations":"Uch chiziqli tenglama","Simplify fraction":"Kasrni qisqartirish","Percentage and change":"Foiz va o‘zgarish","Arithmetic sequence":"Arifmetik progressiya","Geometric sequence":"Geometrik progressiya","2 x 2 matrix":"2 x 2 matritsa","Exact fraction arithmetic":"Kasrlar arifmetikasi","Exponential equation":"Ko‘rsatkichli tenglama","Complex arithmetic":"Kompleks sonlar","Cubic polynomial value":"Kubik ko‘phad qiymati","Rectangle":"To‘g‘ri to‘rtburchak","Square":"Kvadrat","Circle":"Aylana","Ellipse":"Ellips","Triangle":"Uchburchak","Right triangle":"To‘g‘ri burchakli uchburchak","Diamond":"Romb","Trapezoid":"Trapetsiya","Parallelogram":"Parallelogram","Pentagon":"Beshburchak","Hexagon":"Oltiburchak","Octagon":"Sakkizburchak","Star":"Yulduz","Cube":"Kub","Cuboid":"Parallelepiped","Cylinder":"Silindr","Cone":"Konus","Sphere":"Shar","Hemisphere":"Yarim shar","Annulus / ring":"Halqa","Circular sector":"Doira sektori","Circular segment":"Doira segmenti","Triangle (three sides)":"Uchburchak (uch tomon)","Triangle (side-angle-side)":"Uchburchak (tomon-burchak-tomon)","Triangle (angle-side-angle)":"Uchburchak (burchak-tomon-burchak)","Regular polygon":"Muntazam ko‘pburchak","Rhombus from diagonals":"Diagonallardan romb","Rectangular prism":"To‘g‘ri burchakli prizma","Square pyramid":"Kvadrat piramida","Conical frustum":"Kesik konus","Prism / pyramid from base area":"Asos yuzasidan prizma/piramida","Torus (ring)":"Tor (halqa)","Two points / slope":"Ikki nuqta / qiyalik","Two 3D points":"Ikki 3D nuqta","Point to line distance":"Nuqtadan chiziqqacha masofa","3D vectors":"3D vektorlar","Polar to Cartesian":"Qutbdan Dekartga","Cartesian to polar":"Dekartdan qutbga","Area conversion":"Yuza birligini almashtirish","Volume conversion":"Hajm birligini almashtirish","Length conversion":"Uzunlik birligini almashtirish","Width":"Kenglik","Height":"Balandlik","Length":"Uzunlik","Radius":"Radius","Side":"Tomon","Base":"Asos","Area":"Yuza","Volume":"Hajm","Numerator":"Surat","Denominator":"Maxraj","Color":"Rang","Stroke width":"Chiziq qalinligi","Tool":"Vosita","Pen":"Qalam","Text":"Matn","Line":"Chiziq","Arrow":"Strelka","Double arrow":"Ikki tomonlama strelka","Dimension":"O‘lchov","Axes":"O‘qlar","Arc":"Yoy","Check mark":"Belgi","Cross":"Xoch","Snap on hold":"Ushlab turganda tekislash","Select":"Tanlash","Duplicate":"Nusxalash","Rotate 90°":"90° aylantirish","Apply pen style":"Qalam uslubini qo‘llash","Delete layer":"Qatlamni o‘chirish","Grid":"To‘r","Object eraser":"Obyekt o‘chirgichi","Clear":"Tozalash","Precision & style":"Aniqlik va uslub","Snap to grid":"To‘rga biriktirish","15° angle snap":"15° burchak qadami","Snap to vertices":"Uchlarga biriktirish","Solid":"Uzluksiz","Dashed":"Uzlukli","Dotted":"Nuqtali","Fill":"To‘ldirish","Units/px":"Birlik/px","Unit":"Birlik","Text label":"Matnli izoh","Update selected text":"Tanlangan matnni yangilash","Layers & geometry":"Qatlamlar va geometriya","Layer":"Qatlam","Select a layer":"Qatlamni tanlang","To front":"Eng oldinga","Forward":"Oldinga","Backward":"Orqaga","To back":"Eng orqaga","Rotate °":"Aylantirish °","Lock ratio":"Nisbatni saqlash","Apply geometry":"Geometriyani qo‘llash","Align to paper":"Qog‘ozga tekislash","Left":"Chap","Center":"Markaz","Right":"O‘ng","Top":"Yuqori","Middle":"O‘rta","Bottom":"Past","Reload drawing":"Chizmani qayta yuklash","New drawing":"Yangi chizma","Edit drawing":"Chizmani tahrirlash","Add to note":"Qaydga qo‘shish","Draw freely or choose a precise shape. Select a layer to edit its geometry.":"Erkin chizing yoki aniq shakl tanlang. Tahrirlash uchun qatlamni tanlang.","Drag to draw. Hold a freehand stroke to recognize its shape.":"Chizish uchun torting. Shaklni aniqlash uchun qalamni ushlab turing.","Enter label, then click the paper.":"Izohni yozing, keyin qog‘ozni bosing.","Rotate image":"Rasmni aylantirish","Rotated preview":"Aylantirilgan ko‘rinish","Rotate left":"Chapga aylantirish","Rotate right":"O‘ngga aylantirish","Download rotated PNG":"Aylantirilgan PNG’ni yuklash","The original image is unchanged.":"Asl rasm o‘zgarmaydi.","Calendar date":"Kalendar sanasi","Choose calendar date":"Kalendar sanasini tanlang","Link to a specific calendar day":"Kalendar kuniga havola","Block ▾":"Blok ▾","Plain text":"Oddiy matn","Heading 1":"Sarlavha 1","Heading 2":"Sarlavha 2","Heading 3":"Sarlavha 3","Quote":"Iqtibos","To-do":"Vazifa","To-do list":"Vazifalar ro‘yxati","Bulleted list":"Belgili ro‘yxat","Numbered list":"Raqamli ro‘yxat","Callout":"Izoh bloki","Collapsible block":"Yig‘iladigan blok","Code block":"Kod bloki","Table":"Jadval","Divider":"Ajratgich","Flashcard":"Kartochka","Flashcard study":"Kartochkalarni takrorlash","Roadmap":"Yo‘l xaritasi","Database":"Ma’lumotlar bazasi","Vault tasks":"Ombordagi vazifalar","Focus timer":"Fokus taymeri","Mind map":"Aql xaritasi","Drawing":"Chizma","Image or file":"Rasm yoki fayl","Equation":"Tenglama","Flowchart":"Oqim diagrammasi","Add block":"Blok qo‘shish","Link a note":"Qaydni bog‘lash"},"ru":{"Home":"Главная","Insert":"Вставка","Draw":"Рисование","Layout":"Макет","Review":"Рецензирование","View":"Вид","Editing":"Редактирование","Font":"Шрифт","Size":"Размер","Default font":"Шрифт по умолчанию","Mixed sizes":"Разные размеры","Default":"По умолчанию","More":"Ещё","Calculator":"Калькулятор","Scientific":"Научный","Algebra & geometry":"Алгебра и геометрия","Scientific, algebra & geometry · Offline":"Наука, алгебра и геометрия · Офлайн","Basic":"Основные","Trigonometry":"Тригонометрия","Statistics":"Статистика","More functions":"Другие функции","Angle":"Угол","Digits":"Цифры","Expression":"Выражение","Choose a function…":"Выберите функцию…","Quick examples":"Быстрые примеры","Calculation type":"Тип расчёта","Length unit (all dimensions use the same unit)":"Единица длины (для всех размеров)","Enter values, then Calculate.":"Введите значения и вычислите.","Copy calculation":"Копировать расчёт","Copy value":"Копировать значение","Insert in note":"Вставить в заметку","Calculation history (this session)":"История расчётов (сеанс)","Clear history":"Очистить историю","Calculations appear here for this session.":"Здесь появятся расчёты текущего сеанса.","No unit":"Без единицы","No result":"Нет результата","Calculated. Numeric results use floating-point precision.":"Вычислено. Числа с плавающей точкой.","Value copied.":"Значение скопировано.","History cleared.":"История очищена.","Calculation copied. Paste it in a note to insert a formatted block.":"Расчёт скопирован. Вставьте его в заметку как блок.","Calculation":"Расчёт","Algebra":"Алгебра","Plane geometry":"Планиметрия","Solid geometry":"Стереометрия","Coordinates & vectors":"Координаты и векторы","Conversions":"Преобразования","Linear equation":"Линейное уравнение","Quadratic equation":"Квадратное уравнение","Two linear equations":"Два линейных уравнения","Three linear equations":"Три линейных уравнения","Simplify fraction":"Сокращение дроби","Percentage and change":"Процент и изменение","Arithmetic sequence":"Арифметическая прогрессия","Geometric sequence":"Геометрическая прогрессия","2 x 2 matrix":"Матрица 2 x 2","Exact fraction arithmetic":"Точные операции с дробями","Exponential equation":"Показательное уравнение","Complex arithmetic":"Комплексная арифметика","Cubic polynomial value":"Значение кубического полинома","Rectangle":"Прямоугольник","Square":"Квадрат","Circle":"Окружность","Ellipse":"Эллипс","Triangle":"Треугольник","Right triangle":"Прямоугольный треугольник","Diamond":"Ромб","Trapezoid":"Трапеция","Parallelogram":"Параллелограмм","Pentagon":"Пятиугольник","Hexagon":"Шестиугольник","Octagon":"Восьмиугольник","Star":"Звезда","Cube":"Куб","Cuboid":"Параллелепипед","Cylinder":"Цилиндр","Cone":"Конус","Sphere":"Сфера","Hemisphere":"Полусфера","Annulus / ring":"Кольцо","Circular sector":"Круговой сектор","Circular segment":"Круговой сегмент","Triangle (three sides)":"Треугольник (три стороны)","Triangle (side-angle-side)":"Треугольник (сторона-угол-сторона)","Triangle (angle-side-angle)":"Треугольник (угол-сторона-угол)","Regular polygon":"Правильный многоугольник","Rhombus from diagonals":"Ромб по диагоналям","Rectangular prism":"Прямоугольная призма","Square pyramid":"Квадратная пирамида","Conical frustum":"Усечённый конус","Prism / pyramid from base area":"Призма/пирамида по площади основания","Torus (ring)":"Тор (кольцо)","Two points / slope":"Две точки / наклон","Two 3D points":"Две точки в 3D","Point to line distance":"Расстояние от точки до прямой","3D vectors":"Векторы 3D","Polar to Cartesian":"Полярные в декартовы","Cartesian to polar":"Декартовы в полярные","Area conversion":"Перевод площади","Volume conversion":"Перевод объёма","Length conversion":"Перевод длины","Width":"Ширина","Height":"Высота","Length":"Длина","Radius":"Радиус","Side":"Сторона","Base":"Основание","Area":"Площадь","Volume":"Объём","Numerator":"Числитель","Denominator":"Знаменатель","Color":"Цвет","Stroke width":"Толщина линии","Tool":"Инструмент","Pen":"Перо","Text":"Текст","Line":"Линия","Arrow":"Стрелка","Double arrow":"Двойная стрелка","Dimension":"Размерная линия","Axes":"Оси","Arc":"Дуга","Check mark":"Галочка","Cross":"Крест","Snap on hold":"Привязка при удержании","Select":"Выбрать","Duplicate":"Дублировать","Rotate 90°":"Поворот на 90°","Apply pen style":"Применить стиль пера","Delete layer":"Удалить слой","Grid":"Сетка","Object eraser":"Ластик объектов","Clear":"Очистить","Precision & style":"Точность и стиль","Snap to grid":"Привязка к сетке","15° angle snap":"Привязка по 15°","Snap to vertices":"Привязка к вершинам","Solid":"Сплошная","Dashed":"Штриховая","Dotted":"Точечная","Fill":"Заливка","Units/px":"Единиц/px","Unit":"Единица","Text label":"Текстовая метка","Update selected text":"Обновить выбранный текст","Layers & geometry":"Слои и геометрия","Layer":"Слой","Select a layer":"Выберите слой","To front":"На передний план","Forward":"Вперёд","Backward":"Назад","To back":"На задний план","Rotate °":"Поворот °","Lock ratio":"Сохранить пропорции","Apply geometry":"Применить геометрию","Align to paper":"Выравнивание по листу","Left":"Слева","Center":"По центру","Right":"Справа","Top":"Сверху","Middle":"Посередине","Bottom":"Снизу","Reload drawing":"Перезагрузить рисунок","New drawing":"Новый рисунок","Edit drawing":"Редактировать рисунок","Add to note":"Добавить в заметку","Draw freely or choose a precise shape. Select a layer to edit its geometry.":"Рисуйте свободно или выберите фигуру. Выберите слой для изменения геометрии.","Drag to draw. Hold a freehand stroke to recognize its shape.":"Перетащите для рисования. Удерживайте штрих для распознавания фигуры.","Enter label, then click the paper.":"Введите метку и нажмите на лист.","Rotate image":"Повернуть изображение","Rotated preview":"Предпросмотр поворота","Rotate left":"Поворот влево","Rotate right":"Поворот вправо","Download rotated PNG":"Скачать повёрнутый PNG","The original image is unchanged.":"Исходное изображение не изменено.","Calendar date":"Дата календаря","Choose calendar date":"Выберите дату календаря","Link to a specific calendar day":"Ссылка на день календаря","Block ▾":"Блок ▾","Plain text":"Обычный текст","Heading 1":"Заголовок 1","Heading 2":"Заголовок 2","Heading 3":"Заголовок 3","Quote":"Цитата","To-do":"Задача","To-do list":"Список задач","Bulleted list":"Маркированный список","Numbered list":"Нумерованный список","Callout":"Выноска","Collapsible block":"Сворачиваемый блок","Code block":"Блок кода","Table":"Таблица","Divider":"Разделитель","Flashcard":"Карточка","Flashcard study":"Повторение карточек","Roadmap":"Дорожная карта","Database":"База данных","Vault tasks":"Задачи хранилища","Focus timer":"Таймер концентрации","Mind map":"Ментальная карта","Drawing":"Рисунок","Image or file":"Изображение или файл","Equation":"Уравнение","Flowchart":"Блок-схема","Add block":"Добавить блок","Link a note":"Связать заметку"},"tr":{"Home":"Ana sayfa","Insert":"Ekle","Draw":"Çiz","Layout":"Düzen","Review":"Gözden geçir","View":"Görünüm","Editing":"Düzenleme","Font":"Yazı tipi","Size":"Boyut","Default font":"Varsayılan yazı tipi","Mixed sizes":"Karışık boyutlar","Default":"Varsayılan","More":"Daha fazla","Calculator":"Hesap makinesi","Scientific":"Bilimsel","Algebra & geometry":"Cebir ve geometri","Scientific, algebra & geometry · Offline":"Bilimsel, cebir ve geometri · Çevrimdışı","Basic":"Temel","Trigonometry":"Trigonometri","Statistics":"İstatistik","More functions":"Diğer işlevler","Angle":"Açı","Digits":"Basamaklar","Expression":"İfade","Choose a function…":"İşlev seçin…","Quick examples":"Hızlı örnekler","Calculation type":"Hesap türü","Length unit (all dimensions use the same unit)":"Uzunluk birimi (tüm boyutlar aynı birimde)","Enter values, then Calculate.":"Değerleri girip hesaplayın.","Copy calculation":"Hesabı kopyala","Copy value":"Değeri kopyala","Insert in note":"Nota ekle","Calculation history (this session)":"Hesap geçmişi (bu oturum)","Clear history":"Geçmişi temizle","Calculations appear here for this session.":"Bu oturumun hesapları burada görünür.","No unit":"Birimsiz","No result":"Sonuç yok","Calculated. Numeric results use floating-point precision.":"Hesaplandı. Sayılar kayan nokta hassasiyetindedir.","Value copied.":"Değer kopyalandı.","History cleared.":"Geçmiş temizlendi.","Calculation copied. Paste it in a note to insert a formatted block.":"Hesap kopyalandı. Biçimli blok için nota yapıştırın.","Calculation":"Hesap","Algebra":"Cebir","Plane geometry":"Düzlem geometrisi","Solid geometry":"Uzay geometrisi","Coordinates & vectors":"Koordinatlar ve vektörler","Conversions":"Dönüşümler","Linear equation":"Doğrusal denklem","Quadratic equation":"İkinci derece denklem","Two linear equations":"İki doğrusal denklem","Three linear equations":"Üç doğrusal denklem","Simplify fraction":"Kesri sadeleştir","Percentage and change":"Yüzde ve değişim","Arithmetic sequence":"Aritmetik dizi","Geometric sequence":"Geometrik dizi","2 x 2 matrix":"2 x 2 matris","Exact fraction arithmetic":"Tam kesir aritmetiği","Exponential equation":"Üstel denklem","Complex arithmetic":"Karmaşık aritmetik","Cubic polynomial value":"Kübik polinom değeri","Rectangle":"Dikdörtgen","Square":"Kare","Circle":"Çember","Ellipse":"Elips","Triangle":"Üçgen","Right triangle":"Dik üçgen","Diamond":"Eşkenar dörtgen","Trapezoid":"Yamuk","Parallelogram":"Paralelkenar","Pentagon":"Beşgen","Hexagon":"Altıgen","Octagon":"Sekizgen","Star":"Yıldız","Cube":"Küp","Cuboid":"Dikdörtgenler prizması","Cylinder":"Silindir","Cone":"Koni","Sphere":"Küre","Hemisphere":"Yarım küre","Annulus / ring":"Halka","Circular sector":"Daire dilimi","Circular segment":"Daire parçası","Triangle (three sides)":"Üçgen (üç kenar)","Triangle (side-angle-side)":"Üçgen (kenar-açı-kenar)","Triangle (angle-side-angle)":"Üçgen (açı-kenar-açı)","Regular polygon":"Düzgün çokgen","Rhombus from diagonals":"Köşegenlerden eşkenar dörtgen","Rectangular prism":"Dikdörtgen prizma","Square pyramid":"Kare piramit","Conical frustum":"Kesik koni","Prism / pyramid from base area":"Taban alanından prizma/piramit","Torus (ring)":"Torus (halka)","Two points / slope":"İki nokta / eğim","Two 3D points":"İki 3B nokta","Point to line distance":"Noktadan doğruya uzaklık","3D vectors":"3B vektörler","Polar to Cartesian":"Kutupsaldan Kartezyene","Cartesian to polar":"Kartezyenden kutupsala","Area conversion":"Alan dönüşümü","Volume conversion":"Hacim dönüşümü","Length conversion":"Uzunluk dönüşümü","Width":"Genişlik","Height":"Yükseklik","Length":"Uzunluk","Radius":"Yarıçap","Side":"Kenar","Base":"Taban","Area":"Alan","Volume":"Hacim","Numerator":"Pay","Denominator":"Payda","Color":"Renk","Stroke width":"Çizgi kalınlığı","Tool":"Araç","Pen":"Kalem","Text":"Metin","Line":"Çizgi","Arrow":"Ok","Double arrow":"Çift ok","Dimension":"Ölçü","Axes":"Eksenler","Arc":"Yay","Check mark":"Onay işareti","Cross":"Çarpı","Snap on hold":"Basılı tutunca yakala","Select":"Seç","Duplicate":"Çoğalt","Rotate 90°":"90° döndür","Apply pen style":"Kalem stilini uygula","Delete layer":"Katmanı sil","Grid":"Izgara","Object eraser":"Nesne silgisi","Clear":"Temizle","Precision & style":"Hassasiyet ve stil","Snap to grid":"Izgaraya yakala","15° angle snap":"15° açı yakalama","Snap to vertices":"Köşelere yakala","Solid":"Düz","Dashed":"Kesikli","Dotted":"Noktalı","Fill":"Dolgu","Units/px":"Birim/px","Unit":"Birim","Text label":"Metin etiketi","Update selected text":"Seçili metni güncelle","Layers & geometry":"Katmanlar ve geometri","Layer":"Katman","Select a layer":"Katman seçin","To front":"En öne","Forward":"İleri","Backward":"Geri","To back":"En arkaya","Rotate °":"Döndür °","Lock ratio":"Oranı kilitle","Apply geometry":"Geometriyi uygula","Align to paper":"Sayfaya hizala","Left":"Sol","Center":"Orta","Right":"Sağ","Top":"Üst","Middle":"Orta","Bottom":"Alt","Reload drawing":"Çizimi yeniden yükle","New drawing":"Yeni çizim","Edit drawing":"Çizimi düzenle","Add to note":"Nota ekle","Draw freely or choose a precise shape. Select a layer to edit its geometry.":"Serbestçe çizin veya şekil seçin. Geometri için katmanı seçin.","Drag to draw. Hold a freehand stroke to recognize its shape.":"Çizmek için sürükle. Şekli tanımak için basılı tut.","Enter label, then click the paper.":"Etiket girip sayfaya tıklayın.","Rotate image":"Görseli döndür","Rotated preview":"Döndürülmüş önizleme","Rotate left":"Sola döndür","Rotate right":"Sağa döndür","Download rotated PNG":"Döndürülmüş PNG’yi indir","The original image is unchanged.":"Orijinal görsel değişmez.","Calendar date":"Takvim tarihi","Choose calendar date":"Takvim tarihi seçin","Link to a specific calendar day":"Belirli takvim gününe bağlantı","Block ▾":"Blok ▾","Plain text":"Düz metin","Heading 1":"Başlık 1","Heading 2":"Başlık 2","Heading 3":"Başlık 3","Quote":"Alıntı","To-do":"Yapılacak","To-do list":"Yapılacaklar","Bulleted list":"Madde işaretli liste","Numbered list":"Numaralı liste","Callout":"Vurgu kutusu","Collapsible block":"Daraltılabilir blok","Code block":"Kod bloğu","Table":"Tablo","Divider":"Ayırıcı","Flashcard":"Bilgi kartı","Flashcard study":"Kart çalışması","Roadmap":"Yol haritası","Database":"Veritabanı","Vault tasks":"Kasa görevleri","Focus timer":"Odak zamanlayıcısı","Mind map":"Zihin haritası","Drawing":"Çizim","Image or file":"Görsel veya dosya","Equation":"Denklem","Flowchart":"Akış şeması","Add block":"Blok ekle","Link a note":"Nota bağla"},"es":{"Home":"Inicio","Insert":"Insertar","Draw":"Dibujar","Layout":"Disposición","Review":"Revisar","View":"Vista","Editing":"Edición","Font":"Fuente","Size":"Tamaño","Default font":"Fuente predeterminada","Mixed sizes":"Tamaños mixtos","Default":"Predeterminado","More":"Más","Calculator":"Calculadora","Scientific":"Científica","Algebra & geometry":"Álgebra y geometría","Scientific, algebra & geometry · Offline":"Ciencia, álgebra y geometría · Sin conexión","Basic":"Básicas","Trigonometry":"Trigonometría","Statistics":"Estadística","More functions":"Más funciones","Angle":"Ángulo","Digits":"Dígitos","Expression":"Expresión","Choose a function…":"Elegir función…","Quick examples":"Ejemplos rápidos","Calculation type":"Tipo de cálculo","Length unit (all dimensions use the same unit)":"Unidad de longitud (para todas las dimensiones)","Enter values, then Calculate.":"Introduce los valores y calcula.","Copy calculation":"Copiar cálculo","Copy value":"Copiar valor","Insert in note":"Insertar en nota","Calculation history (this session)":"Historial de cálculos (sesión)","Clear history":"Borrar historial","Calculations appear here for this session.":"Aquí aparecen los cálculos de esta sesión.","No unit":"Sin unidad","No result":"Sin resultado","Calculated. Numeric results use floating-point precision.":"Calculado. Precisión de coma flotante.","Value copied.":"Valor copiado.","History cleared.":"Historial borrado.","Calculation copied. Paste it in a note to insert a formatted block.":"Cálculo copiado. Pégalo en la nota como bloque.","Calculation":"Cálculo","Algebra":"Álgebra","Plane geometry":"Geometría plana","Solid geometry":"Geometría espacial","Coordinates & vectors":"Coordenadas y vectores","Conversions":"Conversiones","Linear equation":"Ecuación lineal","Quadratic equation":"Ecuación cuadrática","Two linear equations":"Dos ecuaciones lineales","Three linear equations":"Tres ecuaciones lineales","Simplify fraction":"Simplificar fracción","Percentage and change":"Porcentaje y cambio","Arithmetic sequence":"Sucesión aritmética","Geometric sequence":"Sucesión geométrica","2 x 2 matrix":"Matriz 2 x 2","Exact fraction arithmetic":"Aritmética exacta de fracciones","Exponential equation":"Ecuación exponencial","Complex arithmetic":"Aritmética compleja","Cubic polynomial value":"Valor de polinomio cúbico","Rectangle":"Rectángulo","Square":"Cuadrado","Circle":"Círculo","Ellipse":"Elipse","Triangle":"Triángulo","Right triangle":"Triángulo rectángulo","Diamond":"Rombo","Trapezoid":"Trapecio","Parallelogram":"Paralelogramo","Pentagon":"Pentágono","Hexagon":"Hexágono","Octagon":"Octágono","Star":"Estrella","Cube":"Cubo","Cuboid":"Ortoedro","Cylinder":"Cilindro","Cone":"Cono","Sphere":"Esfera","Hemisphere":"Hemisferio","Annulus / ring":"Corona circular","Circular sector":"Sector circular","Circular segment":"Segmento circular","Triangle (three sides)":"Triángulo (tres lados)","Triangle (side-angle-side)":"Triángulo (lado-ángulo-lado)","Triangle (angle-side-angle)":"Triángulo (ángulo-lado-ángulo)","Regular polygon":"Polígono regular","Rhombus from diagonals":"Rombo por diagonales","Rectangular prism":"Prisma rectangular","Square pyramid":"Pirámide cuadrada","Conical frustum":"Tronco de cono","Prism / pyramid from base area":"Prisma/pirámide desde el área base","Torus (ring)":"Toro (anillo)","Two points / slope":"Dos puntos / pendiente","Two 3D points":"Dos puntos 3D","Point to line distance":"Distancia de punto a recta","3D vectors":"Vectores 3D","Polar to Cartesian":"Polares a cartesianas","Cartesian to polar":"Cartesianas a polares","Area conversion":"Conversión de área","Volume conversion":"Conversión de volumen","Length conversion":"Conversión de longitud","Width":"Ancho","Height":"Altura","Length":"Longitud","Radius":"Radio","Side":"Lado","Base":"Base","Area":"Área","Volume":"Volumen","Numerator":"Numerador","Denominator":"Denominador","Color":"Color","Stroke width":"Grosor del trazo","Tool":"Herramienta","Pen":"Pluma","Text":"Texto","Line":"Línea","Arrow":"Flecha","Double arrow":"Flecha doble","Dimension":"Cota","Axes":"Ejes","Arc":"Arco","Check mark":"Marca de verificación","Cross":"Cruz","Snap on hold":"Ajustar al mantener","Select":"Seleccionar","Duplicate":"Duplicar","Rotate 90°":"Girar 90°","Apply pen style":"Aplicar estilo de pluma","Delete layer":"Eliminar capa","Grid":"Cuadrícula","Object eraser":"Borrador de objetos","Clear":"Borrar","Precision & style":"Precisión y estilo","Snap to grid":"Ajustar a cuadrícula","15° angle snap":"Ajuste angular de 15°","Snap to vertices":"Ajustar a vértices","Solid":"Continua","Dashed":"Discontinua","Dotted":"Punteada","Fill":"Relleno","Units/px":"Unidades/px","Unit":"Unidad","Text label":"Etiqueta de texto","Update selected text":"Actualizar texto seleccionado","Layers & geometry":"Capas y geometría","Layer":"Capa","Select a layer":"Selecciona una capa","To front":"Al frente","Forward":"Adelante","Backward":"Atrás","To back":"Al fondo","Rotate °":"Girar °","Lock ratio":"Bloquear proporción","Apply geometry":"Aplicar geometría","Align to paper":"Alinear con página","Left":"Izquierda","Center":"Centro","Right":"Derecha","Top":"Arriba","Middle":"Medio","Bottom":"Abajo","Reload drawing":"Recargar dibujo","New drawing":"Nuevo dibujo","Edit drawing":"Editar dibujo","Add to note":"Añadir a nota","Draw freely or choose a precise shape. Select a layer to edit its geometry.":"Dibuja libremente o elige una figura. Selecciona una capa para editarla.","Drag to draw. Hold a freehand stroke to recognize its shape.":"Arrastra para dibujar. Mantén el trazo para reconocer la figura.","Enter label, then click the paper.":"Escribe la etiqueta y pulsa la página.","Rotate image":"Girar imagen","Rotated preview":"Vista girada","Rotate left":"Girar a la izquierda","Rotate right":"Girar a la derecha","Download rotated PNG":"Descargar PNG girado","The original image is unchanged.":"La imagen original no cambia.","Calendar date":"Fecha del calendario","Choose calendar date":"Elige fecha del calendario","Link to a specific calendar day":"Enlace a un día del calendario","Block ▾":"Bloque ▾","Plain text":"Texto sin formato","Heading 1":"Título 1","Heading 2":"Título 2","Heading 3":"Título 3","Quote":"Cita","To-do":"Tarea","To-do list":"Lista de tareas","Bulleted list":"Lista con viñetas","Numbered list":"Lista numerada","Callout":"Recuadro","Collapsible block":"Bloque plegable","Code block":"Bloque de código","Table":"Tabla","Divider":"Separador","Flashcard":"Tarjeta","Flashcard study":"Estudio de tarjetas","Roadmap":"Hoja de ruta","Database":"Base de datos","Vault tasks":"Tareas del almacén","Focus timer":"Temporizador de enfoque","Mind map":"Mapa mental","Drawing":"Dibujo","Image or file":"Imagen o archivo","Equation":"Ecuación","Flowchart":"Diagrama de flujo","Add block":"Añadir bloque","Link a note":"Vincular nota"},"ar":{"Home":"الرئيسية","Insert":"إدراج","Draw":"رسم","Layout":"تخطيط","Review":"مراجعة","View":"عرض","Editing":"تحرير","Font":"الخط","Size":"الحجم","Default font":"الخط الافتراضي","Mixed sizes":"أحجام متعددة","Default":"افتراضي","More":"المزيد","Calculator":"آلة حاسبة","Scientific":"علمية","Algebra & geometry":"الجبر والهندسة","Scientific, algebra & geometry · Offline":"علمية وجبر وهندسة · دون اتصال","Basic":"أساسية","Trigonometry":"حساب المثلثات","Statistics":"إحصاء","More functions":"دوال إضافية","Angle":"زاوية","Digits":"أرقام","Expression":"تعبير","Choose a function…":"اختر دالة…","Quick examples":"أمثلة سريعة","Calculation type":"نوع الحساب","Length unit (all dimensions use the same unit)":"وحدة الطول (لكل الأبعاد)","Enter values, then Calculate.":"أدخل القيم ثم احسب.","Copy calculation":"نسخ الحساب","Copy value":"نسخ القيمة","Insert in note":"إدراج في الملاحظة","Calculation history (this session)":"سجل الحسابات (هذه الجلسة)","Clear history":"مسح السجل","Calculations appear here for this session.":"تظهر هنا حسابات هذه الجلسة.","No unit":"بلا وحدة","No result":"لا نتيجة","Calculated. Numeric results use floating-point precision.":"تم الحساب بدقة الفاصلة العائمة.","Value copied.":"تم نسخ القيمة.","History cleared.":"تم مسح السجل.","Calculation copied. Paste it in a note to insert a formatted block.":"تم نسخ الحساب. ألصقه في الملاحظة ككتلة منسقة.","Calculation":"حساب","Algebra":"الجبر","Plane geometry":"هندسة مستوية","Solid geometry":"هندسة مجسمة","Coordinates & vectors":"الإحداثيات والمتجهات","Conversions":"تحويلات","Linear equation":"معادلة خطية","Quadratic equation":"معادلة تربيعية","Two linear equations":"معادلتان خطيتان","Three linear equations":"ثلاث معادلات خطية","Simplify fraction":"تبسيط كسر","Percentage and change":"النسبة والتغير","Arithmetic sequence":"متتالية حسابية","Geometric sequence":"متتالية هندسية","2 x 2 matrix":"مصفوفة 2 × 2","Exact fraction arithmetic":"حساب الكسور الدقيق","Exponential equation":"معادلة أسية","Complex arithmetic":"حساب الأعداد المركبة","Cubic polynomial value":"قيمة كثيرة حدود تكعيبية","Rectangle":"مستطيل","Square":"مربع","Circle":"دائرة","Ellipse":"قطع ناقص","Triangle":"مثلث","Right triangle":"مثلث قائم","Diamond":"معين","Trapezoid":"شبه منحرف","Parallelogram":"متوازي أضلاع","Pentagon":"خماسي","Hexagon":"سداسي","Octagon":"ثماني","Star":"نجمة","Cube":"مكعب","Cuboid":"متوازي مستطيلات","Cylinder":"أسطوانة","Cone":"مخروط","Sphere":"كرة","Hemisphere":"نصف كرة","Annulus / ring":"حلقة","Circular sector":"قطاع دائري","Circular segment":"قطعة دائرية","Triangle (three sides)":"مثلث (ثلاثة أضلاع)","Triangle (side-angle-side)":"مثلث (ضلع-زاوية-ضلع)","Triangle (angle-side-angle)":"مثلث (زاوية-ضلع-زاوية)","Regular polygon":"مضلع منتظم","Rhombus from diagonals":"معين من قطريه","Rectangular prism":"منشور مستطيل","Square pyramid":"هرم مربع","Conical frustum":"مخروط ناقص","Prism / pyramid from base area":"منشور/هرم من مساحة القاعدة","Torus (ring)":"طورس (حلقة)","Two points / slope":"نقطتان / ميل","Two 3D points":"نقطتان ثلاثيتا الأبعاد","Point to line distance":"مسافة نقطة إلى مستقيم","3D vectors":"متجهات ثلاثية الأبعاد","Polar to Cartesian":"قطبية إلى ديكارتية","Cartesian to polar":"ديكارتية إلى قطبية","Area conversion":"تحويل المساحة","Volume conversion":"تحويل الحجم","Length conversion":"تحويل الطول","Width":"عرض","Height":"ارتفاع","Length":"طول","Radius":"نصف القطر","Side":"ضلع","Base":"قاعدة","Area":"مساحة","Volume":"حجم","Numerator":"بسط","Denominator":"مقام","Color":"لون","Stroke width":"سماكة الخط","Tool":"أداة","Pen":"قلم","Text":"نص","Line":"خط","Arrow":"سهم","Double arrow":"سهم مزدوج","Dimension":"قياس","Axes":"محاور","Arc":"قوس","Check mark":"علامة صح","Cross":"صليب","Snap on hold":"محاذاة عند التثبيت","Select":"تحديد","Duplicate":"تكرار","Rotate 90°":"تدوير 90°","Apply pen style":"تطبيق نمط القلم","Delete layer":"حذف الطبقة","Grid":"شبكة","Object eraser":"ممحاة الكائنات","Clear":"مسح","Precision & style":"الدقة والنمط","Snap to grid":"محاذاة للشبكة","15° angle snap":"محاذاة بزاوية 15°","Snap to vertices":"محاذاة للرؤوس","Solid":"متصل","Dashed":"متقطع","Dotted":"منقط","Fill":"تعبئة","Units/px":"وحدة/بكسل","Unit":"وحدة","Text label":"تسمية نصية","Update selected text":"تحديث النص المحدد","Layers & geometry":"الطبقات والهندسة","Layer":"طبقة","Select a layer":"اختر طبقة","To front":"إلى الأمام تمامًا","Forward":"إلى الأمام","Backward":"إلى الخلف","To back":"إلى الخلف تمامًا","Rotate °":"تدوير °","Lock ratio":"قفل النسبة","Apply geometry":"تطبيق الهندسة","Align to paper":"محاذاة للصفحة","Left":"يسار","Center":"وسط","Right":"يمين","Top":"أعلى","Middle":"منتصف","Bottom":"أسفل","Reload drawing":"إعادة تحميل الرسم","New drawing":"رسم جديد","Edit drawing":"تحرير الرسم","Add to note":"إضافة للملاحظة","Draw freely or choose a precise shape. Select a layer to edit its geometry.":"ارسم بحرية أو اختر شكلاً دقيقًا. حدد طبقة لتعديل هندستها.","Drag to draw. Hold a freehand stroke to recognize its shape.":"اسحب للرسم. استمر بالضغط للتعرف على الشكل.","Enter label, then click the paper.":"أدخل التسمية ثم اضغط على الصفحة.","Rotate image":"تدوير الصورة","Rotated preview":"معاينة التدوير","Rotate left":"تدوير لليسار","Rotate right":"تدوير لليمين","Download rotated PNG":"تنزيل PNG بعد التدوير","The original image is unchanged.":"الصورة الأصلية لا تتغير.","Calendar date":"تاريخ التقويم","Choose calendar date":"اختر تاريخ التقويم","Link to a specific calendar day":"رابط ليوم محدد في التقويم","Block ▾":"كتلة ▾","Plain text":"نص عادي","Heading 1":"عنوان 1","Heading 2":"عنوان 2","Heading 3":"عنوان 3","Quote":"اقتباس","To-do":"مهمة","To-do list":"قائمة مهام","Bulleted list":"قائمة نقطية","Numbered list":"قائمة مرقمة","Callout":"مربع تنبيه","Collapsible block":"كتلة قابلة للطي","Code block":"كتلة رمز","Table":"جدول","Divider":"فاصل","Flashcard":"بطاقة","Flashcard study":"مراجعة البطاقات","Roadmap":"خارطة طريق","Database":"قاعدة بيانات","Vault tasks":"مهام الخزنة","Focus timer":"مؤقت التركيز","Mind map":"خريطة ذهنية","Drawing":"رسم","Image or file":"صورة أو ملف","Equation":"معادلة","Flowchart":"مخطط تدفق","Add block":"إضافة كتلة","Link a note":"ربط ملاحظة"}};
const extraRotation={uz:['Aylantirilgan nusxani qaydga qo‘shish','Rasmni aylantirib bo‘lmadi'],ru:['Вставить повёрнутую копию в заметку','Не удалось повернуть изображение'],tr:['Döndürülmüş kopyayı nota ekle','Görsel döndürülemedi'],es:['Insertar copia girada en la nota','No se pudo girar la imagen'],ar:['إدراج نسخة مدورة في الملاحظة','تعذر تدوير الصورة']};for(const [lang,labels] of Object.entries(extraRotation)){REVISION_LABELS[lang]['Insert rotated copy into note']=labels[0];REVISION_LABELS[lang]['Could not rotate image']=labels[1];}
const ENGLISH_LABELS = Object.fromEntries(Object.entries(DICT.en).map(([key,value])=>[value,key]));
let currentLang = "en";

export function t(key) {
  return (DICT[currentLang] && DICT[currentLang][key]) || REVISION_LABELS[currentLang]?.[key] || DICT[currentLang]?.[ENGLISH_LABELS[key]] || DICT.en[key] || key;
}

export function getSavedLanguage() {
  try {
    const saved = localStorage.getItem("xotira-lang");
    if (saved && DICT[saved]) return saved;
  } catch {}
  return "en";
}


const revisionText = new WeakMap();
const revisionAttrs = new WeakMap();
function translateRevisionControls() {
  for (const root of document.querySelectorAll('#note-ribbon, #draw-dialog, #calculator-dialog, #bubble-bar')) {
    for (const option of root.querySelectorAll('option:not([value])')) option.value=option.textContent;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      if(n.parentElement?.closest('script,style,pre,textarea,#reader-path,#note-stats,#saved,#calc-output,#calc-formula,#draw-measure,#calc-history'))continue;
      const original=revisionText.get(n)||n.nodeValue.trim();
      if(!Object.hasOwn(REVISION_LABELS.uz,original)&&!Object.hasOwn(ENGLISH_LABELS,original))continue;
      revisionText.set(n,original);const leading=n.nodeValue.match(/^\s*/)[0],trailing=n.nodeValue.match(/\s*$/)[0];const value=leading+t(original)+trailing;if(n.nodeValue!==value)n.nodeValue=value;
    }
    for(const el of root.querySelectorAll('[title], [placeholder], optgroup[label], button[aria-label], select[aria-label], input[aria-label]')){
      const saved=revisionAttrs.get(el)||{};
      for(const key of ['title','placeholder','label','aria-label'])if(el.hasAttribute(key)){
        const original=saved[key]||el.getAttribute(key);if(!Object.hasOwn(REVISION_LABELS.uz,original)&&!Object.hasOwn(ENGLISH_LABELS,original))continue;saved[key]=original;el.setAttribute(key,t(original));
      }revisionAttrs.set(el,saved);
    }
  }
}

export function applyLanguage(code) {
  const lang = DICT[code] ? code : "en";
  currentLang = lang;
  const meta = LANGUAGES.find(l => l.code === lang) || LANGUAGES[0];
  document.documentElement.lang = lang;
  document.documentElement.dir = meta.dir;
  try { localStorage.setItem("xotira-lang", lang); } catch {}

  for (const [id, key] of Object.entries(ID_MAP)) {
    const el = document.getElementById(id);
    if (el) el.textContent = t(key);
  }
  for (const [id, key] of Object.entries(PH_MAP)) {
    const el = document.getElementById(id);
    if (el) el.placeholder = t(key);
  }
  const cmdSpan = document.querySelector("#open-cmd > span");
  if (cmdSpan) cmdSpan.textContent = t("cmd-search");

  for (const el of document.querySelectorAll("[data-i18n]")) {
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  }
  for (const el of document.querySelectorAll("[data-i18n-ph]")) {
    const key = el.dataset.i18nPh;
    if (key) el.placeholder = t(key);
  }
  translateRevisionControls();
  window.dispatchEvent(new CustomEvent("xotira-lang-change", {detail: {lang}}));
  return lang;
}

const A11Y_KEY = "xotira-a11y";

export function loadA11y() {
  try {
    return {fontScale: "100", lineHeight: "1.68", dyslexia: false, highContrast: false, ...JSON.parse(localStorage.getItem(A11Y_KEY) || "{}")};
  } catch {
    return {fontScale: "100", lineHeight: "1.68", dyslexia: false, highContrast: false};
  }
}

export function applyA11y(prefs) {
  const clean = {
    fontScale: ["90", "100", "112", "125"].includes(String(prefs.fontScale)) ? String(prefs.fontScale) : "100",
    lineHeight: ["1.5", "1.68", "1.95"].includes(String(prefs.lineHeight)) ? String(prefs.lineHeight) : "1.68",
    dyslexia: Boolean(prefs.dyslexia),
    highContrast: Boolean(prefs.highContrast),
  };
  const root = document.documentElement;
  root.style.setProperty("--reader-font-scale", `${Number(clean.fontScale) / 100}`);
  root.style.setProperty("--reader-line-height", clean.lineHeight);
  root.dataset.dyslexia = clean.dyslexia ? "true" : "false";
  root.dataset.contrast = clean.highContrast ? "high" : "normal";
  try { localStorage.setItem(A11Y_KEY, JSON.stringify(clean)); } catch {}
  return clean;
}
