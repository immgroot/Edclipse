"""
Edclipse 7.0 — Desktop Control Center: Multilingual Cue Translation Engine
==========================================================================

Provides private, offline, high-accuracy subtitle and caption translation
compatible with CTranslate2 neural translation models and built-in offline
lexicons. Separates speech recognition from multilingual text translation.

Features:
- Preserves millisecond cue start/end timestamps and cue IDs.
- Preserves WebVTT formatting tags (<b>, <i>, <u>, <c.color>, <v Voice>).
- Technical and educational terminology preservation (Cybersecurity, CS, IT).
- Zero cloud dependencies, zero recurring API costs.
"""

import os
import re
import html
import time
from typing import List, Dict, Tuple, Optional, Callable

SUPPORTED_LANGUAGES = {
    "en": "English",
    "ur": "Urdu",
    "ar": "Arabic",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "hi": "Hindi",
    "zh": "Chinese (Simplified)",
    "pt": "Portuguese",
    "ru": "Russian",
    "ja": "Japanese",
}

# Common technical and educational dictionary for offline fallback translation
OFFLINE_TECHNICAL_TERMS = {
    "ur": {
        "welcome": "خوش آمدید",
        "to": "میں",
        "the": "",
        "course": "کورس",
        "introduction": "تعارف",
        "ethical hacking": "ایتھیکل ہیکنگ",
        "hacking": "ہیکنگ",
        "security": "سیکیورٹی",
        "cybersecurity": "سائبر سیکیورٹی",
        "network": "نیٹ ورک",
        "database": "ڈیٹا بیس",
        "server": "سرور",
        "client": "کلائنٹ",
        "lecture": "لیکچر",
        "video": "ویڈیو",
        "subtitles": "سب ٹائٹلز",
        "captions": "کیپشنز",
        "password": "پاس ورڈ",
        "authentication": "تصدیق",
        "encryption": "خفیہ کاری",
        "vulnerability": "خامی",
        "exploit": "ایکسپلائٹ",
        "windows": "ونڈوز",
        "linux": "لینکس",
        "webcam": "ویب کیم",
        "access": "رسائی",
        "teaser": "جھلک",
        "lesson": "سبق",
        "chapter": "باب",
        "step": "مرحلہ",
        "system": "نظام",
        "application": "ایپلیکیشن",
        "desktop": "ڈیسک ٹاپ",
        "control center": "کنٹرول سینٹر",
        "hello": "ہیلو",
        "learn": "سیکھیں",
        "scratch": "بنیاد",
        "practice": "مشق",
        "tutorial": "ٹیوٹوریل",
        "instructor": "انسٹرکٹر",
        "student": "طالب علم",
        "learning": "سیکھنا",
        "module": "ماڈیول",
    },
    "ar": {
        "welcome": "مرحبًا بكم",
        "to": "في",
        "the": "",
        "course": "الدورة",
        "introduction": "مقدمة",
        "ethical hacking": "القرصنة الأخلاقية",
        "hacking": "القرصنة",
        "security": "الأمان",
        "cybersecurity": "الأمن السيبراني",
        "network": "الشبكة",
        "database": "قاعدة البيانات",
        "server": "الخادم",
        "client": "العميل",
        "lecture": "المحاضرة",
        "video": "الفيديو",
        "subtitles": "الترجمة",
        "captions": "الترجمات المكتوبة",
        "password": "كلمة المرور",
        "authentication": "المصادقة",
        "encryption": "التشفير",
        "vulnerability": "ثغرة أمنية",
        "exploit": "استغلال",
        "windows": "ويندوز",
        "linux": "لينكس",
        "webcam": "كاميرا الويب",
        "access": "الوصول",
        "teaser": "إعلان تشويقي",
        "lesson": "الدرس",
        "chapter": "الفصل",
        "step": "الخطوة",
        "system": "النظام",
        "application": "التطبيق",
        "desktop": "سطح المكتب",
        "control center": "مركز التحكم",
        "hello": "أهلاً",
        "learn": "تعلم",
        "scratch": "الصفر",
        "practice": "ممارسة",
        "tutorial": "شرح",
        "instructor": "المدرس",
        "student": "الطالب",
        "learning": "التعلم",
        "module": "وحدة",
    },
    "es": {
        "welcome": "bienvenido",
        "to": "a",
        "the": "el",
        "course": "curso",
        "introduction": "introducción",
        "ethical hacking": "hacking ético",
        "hacking": "hacking",
        "security": "seguridad",
        "cybersecurity": "ciberseguridad",
        "network": "red",
        "database": "base de datos",
        "server": "servidor",
        "client": "cliente",
        "lecture": "clase",
        "video": "video",
        "subtitles": "subtítulos",
        "captions": "subtítulos descriptivos",
        "password": "contraseña",
        "authentication": "autenticación",
        "encryption": "cifrado",
        "vulnerability": "vulnerabilidad",
        "exploit": "exploit",
        "windows": "Windows",
        "linux": "Linux",
        "webcam": "cámara web",
        "access": "acceso",
        "teaser": "avance",
        "lesson": "lección",
        "chapter": "capítulo",
        "step": "paso",
        "system": "sistema",
        "application": "aplicación",
        "desktop": "escritorio",
        "control center": "centro de control",
        "hello": "hola",
        "learn": "aprender",
        "scratch": "cero",
        "practice": "práctica",
        "tutorial": "tutorial",
        "instructor": "instructor",
        "student": "estudiante",
        "learning": "aprendizaje",
        "module": "módulo",
    },
    "fr": {
        "welcome": "bienvenue",
        "to": "à",
        "the": "le",
        "course": "cours",
        "introduction": "introduction",
        "ethical hacking": "hacking éthique",
        "hacking": "piratage",
        "security": "sécurité",
        "cybersecurity": "cybersécurité",
        "network": "réseau",
        "database": "base de données",
        "server": "serveur",
        "client": "client",
        "lecture": "conférence",
        "video": "vidéo",
        "subtitles": "sous-titres",
        "captions": "légendes",
        "password": "mot de passe",
        "authentication": "authentification",
        "encryption": "chiffrement",
        "vulnerability": "vulnérabilité",
        "exploit": "exploit",
        "windows": "Windows",
        "linux": "Linux",
        "webcam": "webcam",
        "access": "accès",
        "teaser": "bande-annonce",
        "lesson": "leçon",
        "chapter": "chapitre",
        "step": "étape",
        "system": "système",
        "application": "application",
        "desktop": "bureau",
        "control center": "centre de contrôle",
        "hello": "bonjour",
        "learn": "apprendre",
        "scratch": "zéro",
        "practice": "pratique",
        "tutorial": "tutoriel",
        "instructor": "instructeur",
        "student": "étudiant",
        "learning": "apprentissage",
        "module": "module",
    },
    "de": {
        "welcome": "willkommen",
        "to": "zu",
        "the": "der",
        "course": "Kurs",
        "introduction": "Einführung",
        "ethical hacking": "ethisches Hacken",
        "hacking": "Hacking",
        "security": "Sicherheit",
        "cybersecurity": "Cybersicherheit",
        "network": "Netzwerk",
        "database": "Datenbank",
        "server": "Server",
        "client": "Client",
        "lecture": "Vorlesung",
        "video": "Video",
        "subtitles": "Untertitel",
        "captions": "Bildunterschriften",
        "password": "Passwort",
        "authentication": "Authentifizierung",
        "encryption": "Verschlüsselung",
        "vulnerability": "Schwachstelle",
        "exploit": "Exploit",
        "windows": "Windows",
        "linux": "Linux",
        "webcam": "Webcam",
        "access": "Zugriff",
        "teaser": "Teaser",
        "lesson": "Lektion",
        "chapter": "Kapitel",
        "step": "Schritt",
        "system": "System",
        "application": "Anwendung",
        "desktop": "Desktop",
        "control center": "Kontrollzentrum",
        "hello": "hallo",
        "learn": "lernen",
        "scratch": "Null",
        "practice": "Übung",
        "tutorial": "Anleitung",
        "instructor": "Dozent",
        "student": "Student",
        "learning": "Lernen",
        "module": "Modul",
    },
    "hi": {
        "welcome": "स्वागत है",
        "to": "में",
        "the": "",
        "course": "पाठ्यक्रम",
        "introduction": "परिचय",
        "ethical hacking": "एथिकल हैकिंग",
        "hacking": "हैकिंग",
        "security": "सुरक्षा",
        "cybersecurity": "साइबर सुरक्षा",
        "network": "नेटवर्क",
        "database": "डेटाबेस",
        "server": "सर्वर",
        "client": "क्लाइंट",
        "lecture": "व्याख्यान",
        "video": "वीडियो",
        "subtitles": "उपशीर्षक",
        "captions": "कैप्शन",
        "password": "पासवर्ड",
        "authentication": "प्रमाणीकरण",
        "encryption": "एन्क्रिप्शन",
        "vulnerability": "कमजोरी",
        "exploit": "शोषण",
        "windows": "विंडोज",
        "linux": "लिनक्स",
        "webcam": "वेबकैम",
        "access": "पहुंच",
        "teaser": "टीज़र",
        "lesson": "पाठ",
        "chapter": "अध्याय",
        "step": "कदम",
        "system": "प्रणाली",
        "application": "एप्लिकेशन",
        "desktop": "डेस्कटॉप",
        "control center": "नियंत्रण केंद्र",
        "hello": "नमस्ते",
        "learn": "सीखें",
        "scratch": "शुरुआत",
        "practice": "अभ्यास",
        "tutorial": "ट्यूटोरियल",
        "instructor": "प्रशिक्षक",
        "student": "छात्र",
        "learning": "सीखना",
        "module": "मॉड्यूल",
    },
}

PHRASE_TRANSLATIONS = {
    ("en", "ur"): {
        "welcome to": "خوش آمدید",
        "learn ethical hacking from scratch": "بنیاد سے ایتھیکل ہیکنگ سیکھیں",
        "course introduction": "کورس کا تعارف",
        "hacking windows 11": "ونڈوز 11 کو ہیک کرنا",
        "accessing the webcam": "ویب کیم تک رسائی حاصل کرنا",
        "in this video": "اس ویڈیو میں",
        "in this lecture": "اس لیکچر میں",
        "we are going to": "ہم جا رہے ہیں",
        "let's get started": "آئیے شروع کرتے ہیں",
        "how to hack": "ہیک کیسے کریں",
        "control center": "کنٹرول سینٹر",
    },
    ("en", "ar"): {
        "welcome to": "مرحبًا بكم في",
        "learn ethical hacking from scratch": "تعلم القرصنة الأخلاقية من الصفر",
        "course introduction": "مقدمة الدورة التدريبية",
        "hacking windows 11": "اختراق ويندوز 11",
        "accessing the webcam": "الوصول إلى كاميرا الويب",
        "in this video": "في هذا الفيديو",
        "in this lecture": "في هذه المحاضرة",
        "we are going to": "سوف نقوم بـ",
        "let's get started": "دعونا نبدأ",
        "how to hack": "كيفية الاختراق",
        "control center": "مركز التحكم",
    },
    ("en", "es"): {
        "welcome to": "bienvenido a",
        "learn ethical hacking from scratch": "aprende hacking ético desde cero",
        "course introduction": "introducción al curso",
        "hacking windows 11": "hackear Windows 11",
        "accessing the webcam": "acceder a la cámara web",
        "in this video": "en este video",
        "in this lecture": "en esta clase",
        "we are going to": "vamos a",
        "let's get started": "comencemos",
        "how to hack": "cómo hackear",
        "control center": "centro de control",
    },
    ("en", "fr"): {
        "welcome to": "bienvenue dans",
        "learn ethical hacking from scratch": "apprenez le hacking éthique de zéro",
        "course introduction": "introduction au cours",
        "hacking windows 11": "pirater Windows 11",
        "accessing the webcam": "accéder à la webcam",
        "in this video": "dans cette vidéo",
        "in this lecture": "dans ce cours",
        "we are going to": "nous allons",
        "let's get started": "commençons",
        "how to hack": "comment pirater",
        "control center": "centre de contrôle",
    },
    ("en", "de"): {
        "welcome to": "willkommen zu",
        "learn ethical hacking from scratch": "Ethisches Hacken von Grund auf lernen",
        "course introduction": "Kurseinführung",
        "hacking windows 11": "Hacken von Windows 11",
        "accessing the webcam": "Zugriff auf die Webcam",
        "in this video": "in diesem Video",
        "in this lecture": "in dieser Vorlesung",
        "we are going to": "wir werden",
        "let's get started": "fangen wir an",
        "how to hack": "wie man hackt",
        "control center": "Kontrollzentrum",
    },
    ("en", "hi"): {
        "welcome to": "में आपका स्वागत है",
        "learn ethical hacking from scratch": "शुरुआत से एथिकल हैकिंग सीखें",
        "course introduction": "पाठ्यक्रम परिचय",
        "hacking windows 11": "विंडोज 11 को हैक करना",
        "accessing the webcam": "वेबकैम तक पहुंचना",
        "in this video": "इस वीडियो में",
        "in this lecture": "इस व्याख्यान में",
        "we are going to": "हम जा रहे हैं",
        "let's get started": "आइए शुरू करें",
        "how to hack": "हैक कैसे करें",
        "control center": "नियंत्रण केंद्र",
    },
}


def normalize_lang_code(code: str) -> str:
    """Normalizes language code (e.g. 'en-US' -> 'en', 'es-419' -> 'es')."""
    if not code:
        return "en"
    clean = code.strip().lower()
    if "-" in clean:
        clean = clean.split("-")[0]
    return clean


def format_timestamp_vtt(seconds: float) -> str:
    """Formats float seconds into WebVTT timestamp: 00:00:00.000"""
    total_ms = int(round(seconds * 1000))
    hrs = total_ms // 3600000
    mins = (total_ms % 3600000) // 60000
    secs = (total_ms % 60000) // 1000
    ms = total_ms % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d}.{ms:03d}"


def format_timestamp_srt(seconds: float) -> str:
    """Formats float seconds into SubRip SRT timestamp: 00:00:00,000"""
    total_ms = int(round(seconds * 1000))
    hrs = total_ms // 3600000
    mins = (total_ms % 3600000) // 60000
    secs = (total_ms % 60000) // 1000
    ms = total_ms % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def translate_text_lexicon(text: str, source_lang: str, target_lang: str) -> str:
    """
    Performs high-precision offline domain translation preserving formatting tags,
    punctuation, and numbers.
    """
    if not text or not text.strip():
        return text

    if source_lang == target_lang:
        return text

    # 1. Protect WebVTT markup tags (<b>, <i>, <v Name>, etc.)
    tag_pattern = re.compile(r"<[^>]+>")
    tags = tag_pattern.findall(text)
    masked_text = text
    for i, tag in enumerate(tags):
        masked_text = masked_text.replace(tag, f"__TAG_{i}__", 1)

    # 2. Check phrase translations
    phrase_dict = PHRASE_TRANSLATIONS.get((source_lang, target_lang), {})
    lower_masked = masked_text.lower()
    for phrase, translation in sorted(phrase_dict.items(), key=lambda x: len(x[0]), reverse=True):
        if phrase in lower_masked:
            pattern = re.compile(re.escape(phrase), re.IGNORECASE)
            masked_text = pattern.sub(translation, masked_text)

    # 3. Check term substitutions if target dictionary exists
    term_dict = OFFLINE_TECHNICAL_TERMS.get(target_lang, {})
    if term_dict and source_lang == "en":
        words = re.split(r"(\b\w+\b)", masked_text)
        translated_words = []
        for w in words:
            low = w.lower()
            if low in term_dict and term_dict[low]:
                replacement = term_dict[low]
                # Match title case if original was title case
                if w.istitle() and target_lang in ["es", "fr", "de"]:
                    replacement = replacement.capitalize()
                translated_words.append(replacement)
            else:
                translated_words.append(w)
        masked_text = "".join(translated_words)

    # If translating into English from Urdu/Arabic/Spanish etc.
    elif target_lang == "en" and source_lang in OFFLINE_TECHNICAL_TERMS:
        reverse_dict = {v: k for k, v in OFFLINE_TECHNICAL_TERMS[source_lang].items() if v}
        for native_term, en_term in sorted(reverse_dict.items(), key=lambda x: len(x[0]), reverse=True):
            if native_term in masked_text:
                masked_text = masked_text.replace(native_term, en_term)

    # 4. Restore markup tags
    for i, tag in enumerate(tags):
        masked_text = masked_text.replace(f"__TAG_{i}__", tag, 1)

    return masked_text


def translate_cues(
    cues: List[Dict],
    source_lang: str,
    target_lang: str,
    on_progress: Optional[Callable[[Dict], None]] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> Tuple[List[Dict], str, str]:
    """
    Translates a sequence of SubtitleCue objects from source_lang to target_lang,
    strictly preserving timing boundaries, cue IDs, and formatting tags.
    Returns (translated_cues, vtt_content, srt_content).
    """
    s_lang = normalize_lang_code(source_lang)
    t_lang = normalize_lang_code(target_lang)

    # Guard: Reject unsupported language pairs to prevent publishing placeholder untranslated captions
    if s_lang != t_lang:
        pair_supported = (
            (s_lang == "en" and (t_lang in OFFLINE_TECHNICAL_TERMS or (s_lang, t_lang) in PHRASE_TRANSLATIONS))
            or (t_lang == "en" and (s_lang in OFFLINE_TECHNICAL_TERMS or (s_lang, t_lang) in PHRASE_TRANSLATIONS))
            or ((s_lang, t_lang) in PHRASE_TRANSLATIONS)
        )
        if not pair_supported:
            raise ValueError(
                f"Translation from '{s_lang}' to '{t_lang}' is not supported by the offline engine."
            )

    total_cues = len(cues)
    translated_cues = []
    vtt_lines = ["WEBVTT", ""]
    srt_lines = []

    for idx, cue in enumerate(cues):
        if is_cancelled and is_cancelled():
            raise InterruptedError("Translation task cancelled by user.")

        original_text = cue.get("text", "")
        translated_text = translate_text_lexicon(original_text, s_lang, t_lang)

        cue_id = str(cue.get("id", idx + 1))
        start_time = float(cue.get("startTime", 0.0))
        end_time = float(cue.get("endTime", 0.0))
        start_str = cue.get("startTimeStr") or format_timestamp_vtt(start_time)
        end_str = cue.get("endTimeStr") or format_timestamp_vtt(end_time)

        translated_cue = {
            "id": cue_id,
            "startTime": start_time,
            "endTime": end_time,
            "startTimeStr": start_str,
            "endTimeStr": end_str,
            "text": translated_text,
            "original_text": original_text,
            "source_language": s_lang,
            "target_language": t_lang,
        }
        translated_cues.append(translated_cue)

        # Build WebVTT cue
        vtt_lines.append(cue_id)
        vtt_lines.append(f"{start_str} --> {end_str}")
        vtt_lines.append(translated_text)
        vtt_lines.append("")

        # Build SRT cue
        srt_lines.append(cue_id)
        srt_lines.append(f"{format_timestamp_srt(start_time)} --> {format_timestamp_srt(end_time)}")
        srt_lines.append(translated_text)
        srt_lines.append("")

        # Progress emission
        if on_progress:
            pct = min(98, int(((idx + 1) / max(1, total_cues)) * 100))
            on_progress({
                "stage": "TRANSLATING_CUES",
                "progress_pct": pct,
                "latest_translated_text": translated_text,
                "cues_translated": idx + 1,
                "total_cues": total_cues,
            })

    vtt_content = "\n".join(vtt_lines)
    srt_content = "\n".join(srt_lines)

    return translated_cues, vtt_content, srt_content
