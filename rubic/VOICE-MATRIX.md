# RUBIC V4.1 — Voice Matrix

Development only. Production V4 stays unchanged. This branch deliberately has no production deployment trigger.

- 36 supported move tokens × 5 complete-sentence variants; context-aware intros, verified exact subsequence groups, sparse checkpoints and verified face-state milestones.
- Never change, reorder or synthesize solver moves. Every narration plan uses the verified solution snapshot and is deterministic across preview and export.
- The approved voice manifest and its clips are served at public/voice-bank/vi-rubi-001. Missing/unreviewed audio permits silent preview but blocks video export with narration. No eSpeak fallback.
- Generate recording catalog: node rubic/voice-catalog.mjs
- Test: node rubic/check.mjs
- Paid recording is OFF unless explicitly enabled. Install openai[realtime], ffmpeg and ffprobe, use OPENAI_API_KEY only in a trusted environment. Run python rubic/record-narration.py --record --limit 3 --voice marin. Listen to the pilot before bulk recording.
- Review exact words, pronunciation, especially "ngược", "theo", half turn and wide turns; verify clip boundaries and loudness. Approve each manifest entry only after listening; publish the complete reviewed bank, set manifest.approved=true, then run actual browser export and mobile acceptance before production promotion.
- OpenAI Realtime docs: https://developers.openai.com/api/docs/guides/realtime-conversations
- This branch has no recorded OpenAI assets yet. The generated voice is AI, not a human or an exact copy of ChatGPT's app voice.
- ChatGPT Read Aloud handoff: [voice-handoff/README.md](voice-handoff/README.md). Includes the full 229-clip catalog, an eight-line recording pilot, cut markers, and a draft-only MP3 importer. No recorded assets or approvals are included.

Bản thử hiện có 265 đoạn; xem [kịch bản đọc tên 12 công thức](voice-handoff/TEN-CONG-THUC.md).
