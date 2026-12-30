/**
 * Model Groq untuk semua pemanggilan. Daftar model yang dipensiunkan: https://console.groq.com/docs/deprecations
 * Model ini bernalar dulu dan penalarannya ikut memakai max_tokens, jadi batasnya harus longgar.
 */
module.exports = { model: 'openai/gpt-oss-20b', reasoning_effort: 'low', include_reasoning: false };
