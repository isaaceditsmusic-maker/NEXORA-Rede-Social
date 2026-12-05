import { Router } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { requireAuth, AuthenticatedRequest } from './auth.ts';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export const aiRouter = Router();

aiRouter.post('/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
  }

  const { prompt, history, language } = req.body ?? {};
  if (typeof prompt !== 'string' || prompt.trim().length === 0 || prompt.length > 4000) {
    return res.status(400).json({ error: 'Prompt must be a non-empty string up to 4000 characters.' });
  }

  const langLabel = typeof language === 'string' ? language : 'pt';
  const contextHistory = Array.isArray(history)
    ? history
        .slice(-8)
        .filter((m) => m && typeof m.role === 'string' && typeof m.text === 'string')
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text.slice(0, 800)}`)
        .join('\n')
    : '';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: contextHistory ? `${contextHistory}\nUser: ${prompt.trim()}` : prompt.trim(),
      config: {
        systemInstruction: `You are NEXORA AI, the integrated assistant for the NEXORA international social platform. Respond clearly, accurately, and concisely in language "${langLabel}". Help users with questions, content strategy, translation, commerce insights, and creator growth.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    res.json({ reply: response.text ?? '', model: 'gemini-4-hydrogen' });
  } catch (error: unknown) {
    console.error('Gemini /chat error:', error);
    const message = error instanceof Error ? error.message : 'AI generation failed.';
    res.status(502).json({ error: message });
  }
});

aiRouter.post('/translate', requireAuth, async (req: AuthenticatedRequest, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
  }

  const { text, targetLanguage } = req.body ?? {};
  if (typeof text !== 'string' || text.trim().length === 0 || text.length > 3000) {
    return res.status(400).json({ error: 'Text must be a non-empty string up to 3000 characters.' });
  }
  const target = typeof targetLanguage === 'string' ? targetLanguage.slice(0, 32) : 'en';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Translate the following text into ${target}. Output only the natural translation with no extra commentary.\n\nText:\n${text.trim()}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    res.json({ translatedText: (response.text ?? '').trim(), targetLanguage: target });
  } catch (error: unknown) {
    console.error('Gemini /translate error:', error);
    res.status(502).json({ error: error instanceof Error ? error.message : 'Translation failed.' });
  }
});

aiRouter.post('/captions', requireAuth, async (req: AuthenticatedRequest, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
  }

  const { topic, format, language } = req.body ?? {};
  if (typeof topic !== 'string' || topic.trim().length < 2 || topic.length > 600) {
    return res.status(400).json({ error: 'Topic must be between 2 and 600 characters.' });
  }
  const lang = typeof language === 'string' ? language : 'pt';
  const contentType = typeof format === 'string' ? format : 'post';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate engaging social media copy in language "${lang}" for a NEXORA ${contentType} about: ${topic.trim()}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            caption: { type: Type.STRING, description: 'Polished social caption ready to publish.' },
            hashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Up to 6 relevant hashtags without spaces.',
            },
            hook: { type: Type.STRING, description: 'Short opening hook line.' },
          },
        },
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (error: unknown) {
    console.error('Gemini /captions error:', error);
    res.status(502).json({ error: error instanceof Error ? error.message : 'Caption generation failed.' });
  }
});

aiRouter.post('/summarize', requireAuth, async (req: AuthenticatedRequest, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
  }

  const { title, description, language } = req.body ?? {};
  if (typeof title !== 'string' || title.trim().length === 0) {
    return res.status(400).json({ error: 'Title is required.' });
  }
  const desc = typeof description === 'string' ? description.slice(0, 4000) : '';
  const lang = typeof language === 'string' ? language : 'pt';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Summarize this video/content in language "${lang}":\nTitle: ${title}\nDetails: ${desc}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: 'Concise 2-3 sentence summary.' },
            keyTakeaways: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 concise bullet takeaways.',
            },
          },
        },
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (error: unknown) {
    console.error('Gemini /summarize error:', error);
    res.status(502).json({ error: error instanceof Error ? error.message : 'Summarization failed.' });
  }
});

aiRouter.post('/smart-search', requireAuth, async (req: AuthenticatedRequest, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
  }

  const { query, language } = req.body ?? {};
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 300) {
    return res.status(400).json({ error: 'Query must be between 2 and 300 characters.' });
  }
  const lang = typeof language === 'string' ? language : 'pt';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this search query for NEXORA social super-app (language "${lang}"): "${query.trim()}"`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendedModules: { type: Type.ARRAY, items: { type: Type.STRING } },
            intentSummary: { type: Type.STRING },
          },
        },
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (error: unknown) {
    console.error('Gemini /smart-search error:', error);
    res.status(502).json({ error: error instanceof Error ? error.message : 'Smart search failed.' });
  }
});
