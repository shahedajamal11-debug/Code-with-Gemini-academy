# Code with Gemini Academy

A browser-based coding academy with 36 lessons, quizzes, progress tracking, an isolated code preview, and a server-side AI tutor.

## Netlify settings
- Build command: leave blank
- Publish directory: .
- Functions directory: netlify/functions
- Environment variable: OPENROUTER_API_KEY (Functions scope)

The tutor uses OpenRouter model google/gemma-4-31b-it:free. The API key is read only by the Netlify Function and is never included in browser code.
