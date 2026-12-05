import React, { useState } from 'react';
import { Sparkles, Languages, Search, PenTool, Send, Copy, Check } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';

export function AiModule() {
  const { idToken, language } = useAuth();
  const [tool, setTool] = useState<'chat' | 'translate' | 'captions' | 'search'>('chat');

  // Chat state
  const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [prompt, setPrompt] = useState('');

  // Translate state
  const [sourceText, setSourceText] = useState('');
  const [targetLang, setTargetLang] = useState('English');
  const [translatedOutput, setTranslatedOutput] = useState('');
  const [copied, setCopied] = useState(false);

  // Captions state
  const [captionTopic, setCaptionTopic] = useState('');
  const [captionResult, setCaptionResult] = useState<{ hook?: string; caption?: string; hashtags?: string[] } | null>(null);

  // Smart search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<{ keywords?: string[]; recommendedModules?: string[]; intentSummary?: string } | null>(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    const msg = prompt.trim();
    setPrompt('');
    setErrorMsg(null);
    const nextHistory = [...chatHistory, { role: 'user' as const, text: msg }];
    setChatHistory(nextHistory);
    setBusy(true);

    try {
      const res = await apiFetch<{ reply: string }>(
        '/api/ai/chat',
        {
          method: 'POST',
          body: JSON.stringify({ prompt: msg, history: nextHistory, language }),
        },
        idToken
      );
      setChatHistory((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao comunicar com NEXORA AI.');
    } finally {
      setBusy(false);
    }
  };

  const handleTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceText.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setCopied(false);
    try {
      const res = await apiFetch<{ translatedText: string }>(
        '/api/ai/translate',
        {
          method: 'POST',
          body: JSON.stringify({ text: sourceText, targetLanguage: targetLang }),
        },
        idToken
      );
      setTranslatedOutput(res.translatedText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro na tradução.');
    } finally {
      setBusy(false);
    }
  };

  const handleCaptions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captionTopic.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ hook?: string; caption?: string; hashtags?: string[] }>(
        '/api/ai/captions',
        {
          method: 'POST',
          body: JSON.stringify({ topic: captionTopic, format: 'reel', language }),
        },
        idToken
      );
      setCaptionResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar conteúdo.');
    } finally {
      setBusy(false);
    }
  };

  const handleSmartSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ keywords?: string[]; recommendedModules?: string[]; intentSummary?: string }>(
        '/api/ai/smart-search',
        {
          method: 'POST',
          body: JSON.stringify({ query: searchQuery, language }),
        },
        idToken
      );
      setSearchResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro na pesquisa inteligente.');
    } finally {
      setBusy(false);
    }
  };

  const copyTranslation = () => {
    if (!translatedOutput) return;
    void navigator.clipboard?.writeText(translatedOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900/90 rounded-xl w-fit">
        {([
          ['chat', 'Assistente Geral', Sparkles],
          ['translate', 'Tradutor', Languages],
          ['captions', 'Criador de Conteúdo', PenTool],
          ['search', 'Pesquisa Inteligente', Search],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTool(key)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
              tool === key
                ? 'bg-white dark:bg-[#0D111A] text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5 text-[#0066FF]" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-600 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {tool === 'chat' && (
        <section className="nexora-surface rounded-2xl flex flex-col min-h-[500px] overflow-hidden">
          <div className="p-4 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">NEXORA AI — Assistente Integrado</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Respostas em tempo real para criadores, comércio e produtividade.
              </p>
            </div>
            {chatHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setChatHistory([])}
                className="text-xs text-slate-500 hover:text-[#0066FF] cursor-pointer"
              >
                Limpar conversa
              </button>
            )}
          </div>
          <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[420px]">
            {chatHistory.length === 0 ? (
              <p className="text-xs text-slate-500">
                Pergunte qualquer questão, peça ideias de roteiro para vídeos ou estratégias de crescimento na NEXORA.
              </p>
            ) : (
              chatHistory.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[82%] rounded-2xl p-3.5 text-sm whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#0066FF] text-white shadow-sm'
                        : 'bg-slate-50 dark:bg-[#06080D] border border-slate-200/80 dark:border-slate-800/80 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleChat} className="p-3.5 border-t border-slate-200/80 dark:border-slate-800/80 flex gap-2">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Escreva a sua pergunta para a NEXORA AI..."
              className="nexora-input flex-1 px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="nexora-btn-primary px-4 py-2.5 text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{busy ? '...' : 'Enviar'}</span>
            </button>
          </form>
        </section>
      )}

      {tool === 'translate' && (
        <form onSubmit={handleTranslate} className="nexora-surface rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Tradução Internacional Automática</h3>
          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            rows={4}
            placeholder="Cole o texto ou mensagem a traduzir..."
            className="nexora-input px-3.5 py-2.5 text-sm"
          />
          <div className="flex items-center gap-3">
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="nexora-input w-auto px-3 py-2 text-xs"
            >
              <option value="English">Inglês</option>
              <option value="Portuguese">Português</option>
              <option value="Spanish">Espanhol</option>
              <option value="French">Francês</option>
              <option value="German">Alemão</option>
              <option value="Japanese">Japonês</option>
            </select>
            <button type="submit" disabled={busy} className="nexora-btn-primary px-4 py-2 text-xs disabled:opacity-50">
              {busy ? 'A traduzir...' : 'Traduzir'}
            </button>
          </div>
          {translatedOutput && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#06080D] border border-slate-200 dark:border-slate-800 text-sm flex items-start justify-between gap-3">
              <p className="whitespace-pre-wrap">{translatedOutput}</p>
              <button
                type="button"
                onClick={copyTranslation}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-[#0066FF] shrink-0 cursor-pointer"
                title="Copiar tradução"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}
        </form>
      )}

      {tool === 'captions' && (
        <form onSubmit={handleCaptions} className="nexora-surface rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Gerador de Legendas & Conteúdo</h3>
          <input
            type="text"
            value={captionTopic}
            onChange={(e) => setCaptionTopic(e.target.value)}
            placeholder="Tema da publicação, reel ou produto..."
            className="nexora-input px-3.5 py-2.5 text-sm"
          />
          <button type="submit" disabled={busy} className="nexora-btn-primary px-4 py-2 text-xs disabled:opacity-50">
            {busy ? 'A gerar...' : 'Gerar Legenda e Hashtags'}
          </button>
          {captionResult && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#06080D] border border-slate-200 dark:border-slate-800 space-y-2 text-sm">
              {captionResult.hook && <p className="font-semibold text-[#0066FF]">{captionResult.hook}</p>}
              {captionResult.caption && <p>{captionResult.caption}</p>}
              {captionResult.hashtags && (
                <p className="text-xs text-slate-500">{captionResult.hashtags.map((h) => `#${h}`).join(' ')}</p>
              )}
            </div>
          )}
        </form>
      )}

      {tool === 'search' && (
        <form onSubmit={handleSmartSearch} className="nexora-surface rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Pesquisa Inteligente NEXORA</h3>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Descreva o que procura (ex: cursos de design, vagas remotas, equipamentos áudio)..."
            className="nexora-input px-3.5 py-2.5 text-sm"
          />
          <button type="submit" disabled={busy} className="nexora-btn-primary px-4 py-2 text-xs disabled:opacity-50">
            {busy ? 'A analisar...' : 'Analisar Intenção de Pesquisa'}
          </button>
          {searchResult && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#06080D] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <p className="font-semibold text-sm text-slate-900 dark:text-white">{searchResult.intentSummary}</p>
              <p className="text-slate-500">
                Módulos recomendados: {searchResult.recommendedModules?.join(' · ')}
              </p>
              <p className="text-[#0066FF]">
                Palavras-chave: {searchResult.keywords?.join(' · ')}
              </p>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
