# Memory Map V53 — Phenomenal Explosion

## Ochiq ish maydoni va fayllarni tiklash

| Fayl | O‘zgarish | Tekshiruv |
| --- | --- | --- |
| `markdown_mirror.py` | Markdown va asl biriktirmalar yoniga `_meta/MemoryMap AI Index.json` yoziladi. Har bir fayl avval vaqtinchalik joyga yozilib diskka chiqariladi, keyin manzilga atomar joylanadi. Jurnal uzilib qolgan sinxronlashni davom ettiradi. Manifest boshqaradigan fayllargagina tegiladi. | Sinxronlash ikkinchi faylga kelganda uzildi. Qayta urinishda ikkala fayl yangilandi, tashqi `MOC-Reference.md` saqlandi. |
| `vault.py` | Vault yozuvlari tranzaksiyada, faylni almashtirish esa tekshirilgan checksum bilan saqlanadi. OS qulfi yaroqsiz fayl turini rad etadi. DOCX va PDF’ning saqlangan versiyalari hamda izohlari vault ichida shifrlanadi. | Fayl avvalgi holatga qaytarildi. Tiklash kaliti bilan vault kaliti almashtirilgach ham eski versiya ochildi. |
| `app.py`, `web/app.js`, `web/index.html` | **Copy current note for AI** joriy qaydni Markdown sifatida nusxalaydi. **Export for AI** Markdown, JSON indeks va asl biriktirmalarni bitta ZIP’da beradi. Markdown mirror uchun `Open Workspace` manzili taklif qilinadi va sinxronlash xatosi ko‘rsatiladi. | ZIP ichidagi indeks, biriktirma va qayd yo‘llari tekshirildi. Parol bilan himoyalangan qaydlar ochiq nusxadan chiqarib tashlandi. |

Shifrlangan `.xotira` asosiy vault sifatida qoladi. `.lock` faylining o‘zi eski jarayon ishlayotganini bildirmaydi. Jarayon tugaganda OS eksklyuziv qulfni bo‘shatadi. Ochiq ish maydoni tanlangan mahalliy papkaga yoziladi. Obsidian’dagi import qilingan `source/path` tuzilmasi saqlanadi. Tashqaridan tahrirlangan fayl aniqlansa, ilova uning ustidan yozish o‘rniga ziddiyatni ko‘rsatadi.

## Graf va hujjat ko‘rinishi

| Fayl | O‘zgarish | Tekshiruv |
| --- | --- | --- |
| `web/graph.js`, `web/index.html` | 3D nomlari shar ustiga chiqadi. Uzun nomlar satrlarga bo‘linadi. Tanlangan nomga ustuvorlik beriladi, to‘qnashuvlar fazoviy kataklarda tekshiriladi. | Uzun universitet nomi to‘liq chizildi. Yorliq pastki chegarasi tanlangan shar tepasida qoldi. |
| `web/styles.css`, `web/attachment-markup.js`, `web/viewer.js` | Word sarlavhalari qog‘ozning matn rangini oladi. PDF tuvali ekrandagi o‘lchamidan alohida piksel zichligida chiziladi. Qalam, marker va izohlar vektor qatlamida ishlaydi. Qatlam palitrasi va qaytarish amallari qo‘shildi. | Brauzerda hujjat va izoh oqimlari tekshirildi. Qalam qatlami uzun sahifa uchun ham raster piksellarga bog‘lanmaydi. |

Zich joyda boshqa nom va sharlarni yopib yuboradigan kichik yorliqlar uchun bo‘sh joy kerak. Tanlangan yozuvga ustuvorlik beriladi. Kamera ko‘rinishidan tashqaridagi yozuv uchun grafni siljitish yoki yaqinlashtirish mumkin.

## Word va PDF amallari

| Fayl | O‘zgarish | Tekshiruv |
| --- | --- | --- |
| `document_edit.py`, `document_preview.py`, `web/word-structure.js` | Oddiy Word jadvallarida qator va ustun amallari, yonma-yon kataklarni birlashtirish/ajratish hamda mustaqil bo‘limlarni ko‘chirish qo‘shildi. Qulfda blok qo‘shish yoki o‘chirish rad etiladi. | Jadval kataklari haqiqiy DOCX XML’da o‘zgardi. Portret va albom bo‘limlari boshqa tartibda o‘qildi. |
| `pdf_content.py`, `web/pdf-studio.js` | Sahifalarni miniatyurada tartiblash, aylantirish, olib tashlash, ajratib eksport qilish va shu qayddagi boshqa PDF’larni oxiriga qo‘shish qo‘shildi. Hujjatga tegishli izohlar sahifa bilan birga siljiydi. Qulf PDF matnining mavjud o‘lchamidan chiqishini rad etadi. | Sahifalar tartibi va aylanishi yuklab olingan PDF’da tekshirildi. Izoh boshqa sahifaga siljidi, nusxa tiklanganda joyiga qaytdi. |
| `web/material-format.js`, `web/inline-format.js`, `web/notion-editor.js` | Matn rangi va marker ranglari, tanlangan uslubni saqlash va qo‘llash, Word uchun shrift oilasini ko‘chirish, tayyor sarlavha va asosiy matn uslublari qo‘shildi. Joylashtirish odatda oddiy matn. Ixtiyoriy formatli rejim faqat ruxsat qilingan matn uslublarini oladi. | Matn rangi tanlandi, tasdiq oynasida ko‘rindi va qayta ochilgan Word faylida saqlandi. |
| `web/material-review.js`, `web/material-history.js`, `app.py`, `vault.py` | Joriy tahrir uchun oldin/keyin ko‘rinishi, hammasini qabul qilish yoki rad etish, ikki fayl matnini solishtirish, avvalgi versiyani tiklash va bir nechta biriktirmadan matn yoki mashq bloklarini JSON’ga ajratish qo‘shildi. | Brauzerda rang tahriri tasdiqlandi va oldingi versiya solishtirishda ko‘rindi. Tiklash joriy holatni ham keyingi nusxa sifatida saqladi. |

Word maket qulfi ko‘ruvchida o‘lchangan joylashuvni tekshiradi. Word’ning barcha sahifalash qoidalari, suzuvchi obyektlari va turli bog‘langan kolontitullari to‘liq tahrirlanmaydi. Vertikal birlashgan katakli jadvallarda strukturaviy almashtirish rad etiladi, katak ichidagi matn tahriri ishlaydi. PDF OCR bir tekis fonli, tekis skan sahifalariga mo‘ljallangan. Aylantirilgan sahifani yana aylantirish va tartiblash mumkin, uning joyida matn tahriri joriy dvigatelda cheklangan. Ikki fayl solishtiruvi matn asosida. Mashq ajratish sarlavha va tartib raqami andozalariga tayangan, ommaviy eksport asl fayllarni o‘zgartirmaydi. Vektor qatlamining Undo/Redo holati ochiq sahifa seansida ishlaydi. Saqlangan DOCX/PDF holatlari versiyalar oynasidan qaytariladi.

## Sinovlar

`tests/test_material_layouts.py` ochiq fayllarni tiklash, Word tuzilmasi, PDF sahifalari, OCR, izoh va versiya tiklashini qamraydi. `tests/test_graph_arrange.mjs` yuqoridagi to‘liq nomni sinaydi. `tests/test_v32_markup.mjs` izoh qatlamini tekshiradi. `tests/browser/workspace_v51.py` Word/PDF tahriri, rang, solishtirish, OCR va yuklab olingan PDF sahifalarini tekshiradi.
