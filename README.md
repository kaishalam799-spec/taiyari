# Taiyari · RGPV EE 5th Semester

A phone-first daily study app for **RGPV B.Tech Electrical Engineering, 5th semester**. It works offline once opened.

## 📲 Install on your phone: **https://kaishalam799-spec.github.io/taiyari/install.html**

Free, and **no GitHub account or sign-in is needed**. Open the link on your phone and tap **Install**. You don't need to download anything from this GitHub page.

| Paper | Subject | Lessons |
|---|---|---|
| EE501 | Electrical Machine-II | 17 |
| EE502 | Power Electronics | 15 |
| EE503(A) | Power Generation & Economy | 11 |
| EE504(A) | Industrial Electronics | 9 |
| EE506 | MATLAB | 3 |

**55 lessons · 112 exam diagrams · 268 MCQs**, plus formula sheets, solved numericals, model answers and likely exam questions.

## Open it on your phone
1. Open **https://kaishalam799-spec.github.io/taiyari/install.html** in Chrome (Android) or Safari (iPhone).
   If the link opened inside WhatsApp or Instagram, tap **⋮ → Open in Chrome** first.
2. Tap **Install Taiyari**, or Chrome menu ⋮ → **Install app**. On iPhone: Share → **Add to Home Screen**.
3. Open it once while online; after that it works offline.
4. To send it to friends, use **Style → Share Taiyari** in the app.

## The 35-day plan
- **Days 1–30**: about two lessons a day. One core subject (EM-II or PE) is paired with one lighter subject (PGE, IE or MATLAB).
- **Days 31–35**: revision. Each day has one subject's formula sheet, a diagram drill and a quiz, and the last day is a full mock.
- Missed a day? The pending lessons show up on the Today screen under "Catch up".

## Each lesson
Concept → key formulas → diagrams (with "how to draw" tips and a hide-and-draw mode) → exam answer → solved numericals → quiz (wrong answers go to your Weak list) → likely questions with marks.

## Ten design styles
Liquid Glass (default), Glassmorphism, Neumorphism, Claymorphism, Skeuomorphism, Brutalism, Minimalism, Maximalism, Bento Grid and Spatial UI. Switch them under **Style**.

## Editing content
Lessons are plain text in `content/*.txt`. Rebuild with:

```
python3 scripts/build.py
```

This validates every lesson, draws `!graph` waveforms into SVG, sanitises diagrams and writes `data/*.json`. The study order is in `scripts/plan.json`.

See [SECURITY.md](SECURITY.md) for the security setup.
