/*
 * Hermetic tests. A real LLM_API_KEY in backend/.env must never
 * reach the network from this suite. Files that stub fetch and
 * exercise the client set LLM_DISABLED=false for that case only.
 */
process.env.LLM_DISABLED = "true";
