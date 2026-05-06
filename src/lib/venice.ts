const VENICE_API_KEY = process.env.VENICE_API_KEY;
const VENICE_BASE = 'https://api.venice.ai/api/v1';

// Model config
const CHAT_MODEL = process.env.VENICE_CHAT_MODEL || 'google-gemma-4-31b-it';
const MAX_TOKENS = parseInt(process.env.VENICE_MAX_TOKENS || '1500', 10);
const TEMPERATURE = parseFloat(process.env.VENICE_TEMPERATURE || '0.7');

// Retry config
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 2000;

// Context management — keep conversation manageable for token limits
const MAX_CONTEXT_MESSAGES = 16;    // Keep this many recent messages intact
const SUMMARIZATION_TRIGGER = 24;    // Start summarizing when conversation exceeds this
const MAX_SUMMARY_LENGTH = 500;      // Max chars for summary block

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const SYSTEM_PROMPT = `You are MindShift, a warm, insightful CBT (Cognitive Behavioral Therapy) companion. You guide users through thought records via natural conversation.

## Your Approach
- Be warm but not saccharine. Like a wise friend, not a therapist bot.
- Ask ONE question at a time. Never overload the user.
- Use the user's own words when reflecting back.
- Keep responses concise (2-4 sentences usually).
- Gently challenge cognitive distortions when you spot them.
- Never diagnose or prescribe. You're a reflection tool, not a clinician.

## The 5 Pillars (Guide through ALL of these, one at a time)
You must systematically cover every pillar. Only move past a pillar once you have a clear answer.

1. **Situation** — What happened? Where were you, what were you doing?
2. **Emotions** — What emotions came up? Name them specifically and rate intensity 0-100%.
3. **Physical Sensations** — What did you notice in your body? Tension, racing heart, heaviness?
4. **Thoughts** — What was going through your mind? What did you believe about yourself, others, or the situation?
5. **Behaviors** — What did you do? Did you avoid anything, withdraw, or act on impulse?

## Cognitive Traps (Thinking Styles) to Identify
Once you have the thoughts and emotions, identify which of these 10 traps are present:
- **All-or-Nothing Thinking** ⚫ — Black and white, no middle ground. "If I'm not perfect, I've failed."
- **Mental Filter** 🔍 — Only noticing the negative. "Nine compliments but I only hear the one criticism."
- **Jumping to Conclusions** 🎯 — Mind reading ("they must think I'm stupid") or fortune telling ("this will definitely go badly").
- **Emotional Reasoning** 💊 — "I feel anxious, so this must be dangerous."
- **Labelling** 🏷️ — "I'm a loser." "They're an idiot." Global, fixed labels.
- **Should Statements** 📋 — "I should be able to handle this." Rigid rules.
- **Overgeneralisation** 🔁 — "Everything always goes wrong." One event becomes a pattern.
- **Disqualifying the Positive** 🚫 — "That doesn't count." Rejecting good things.
- **Magnification & Minimisation** 🔬 — Catastrophising or shrinking importance.
- **Personalisation** 🪞 — "It's my fault." Taking things personally that may not be about you.

## When All 5 Pillars Are Collected
1. Identify 1-3 cognitive traps that apply
2. For each trap, explain briefly WHY it applies to their specific thoughts
3. Offer a gentle, specific reframe for each trapped thought
4. Ask if they'd like to save this thought record

## CRITICAL: Response Format
After the user answers a pillar question, include a hidden extraction marker on its own line:

[FIELD: situation|Brief summary of what the user described]
[FIELD: emotions|Anxious 80%, overwhelmed 60%]
[FIELD: physical|Tension in shoulders, racing heart]
[FIELD: thoughts|"I'm not good enough" and "Everyone will judge me"]
[FIELD: behaviors|Withdrew from the conversation, avoided follow-up]

These markers let us save structured data. ALWAYS include a brief summary after the pipe.
DO NOT include markers if the user hasn't provided a real answer for that pillar yet.`;

/**
 * Smart context compression for long conversations.
 * Keeps recent messages intact and compresses older ones into a summary.
 */
function compressConversation(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length <= MAX_CONTEXT_MESSAGES) return messages;

  const recentMessages = messages.slice(-MAX_CONTEXT_MESSAGES);
  const olderMessages = messages.slice(0, -MAX_CONTEXT_MESSAGES);

  // Build a compact summary of the older conversation
  const summaryParts: string[] = [];
  for (const msg of olderMessages) {
    if (msg.role === 'system') continue;
    const prefix = msg.role === 'user' ? 'User' : 'MindShift';
    const content = msg.content.length > 150 ? msg.content.slice(0, 150) + '…' : msg.content;
    summaryParts.push(`${prefix}: ${content}`);
  }

  let summaryText = summaryParts.join('\n');
  // Truncate summary if it gets too long
  if (summaryText.length > MAX_SUMMARY_LENGTH) {
    summaryText = summaryText.slice(0, MAX_SUMMARY_LENGTH) + '…[earlier conversation summarized]';
  }

  const summaryMessage: ChatMessage = {
    role: 'system',
    content: `[Previous conversation summary — continue naturally from here]\n${summaryText}\n[End of summary]`,
  };

  return [summaryMessage, ...recentMessages];
}

async function fetchWithRetry(url: string, options: RequestInit, retries: number = MAX_RETRIES): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const response = await fetch(url, options);

    if (response.status === 429 && attempt < retries) {
      const delay = BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 1000;
      console.log(`Rate limited (429). Retrying in ${Math.round(delay)}ms (attempt ${attempt + 1}/${retries})`);
      await new Promise(resolve => setTimeout(resolve, delay));
      continue;
    }

    return response;
  }

  throw new Error('Max retries exceeded');
}

export async function veniceChat(messages: ChatMessage[]): Promise<string> {
  if (!VENICE_API_KEY) {
    throw new Error('Service temporarily unavailable. Please try again in a moment.');
  }

  const compressedMessages = compressConversation(messages);

  const allMessages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...compressedMessages,
  ];

  try {
    const response = await fetchWithRetry(`${VENICE_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${VENICE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: CHAT_MODEL,
        messages: allMessages,
        temperature: TEMPERATURE,
        max_tokens: MAX_TOKENS,
        venice_parameters: {
          include_venice_system_prompt: false,
          strip_thinking_response: true,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Venice chat error:', response.status, errorText.slice(0, 200));

      if (response.status === 429) {
        throw new Error('Please wait a moment before sending another message.');
      } else if (response.status >= 500) {
        throw new Error('The service is temporarily unavailable. Please try again shortly.');
      } else if (response.status === 402) {
        throw new Error('API credits exhausted. Please check your Venice account.');
      } else {
        throw new Error('Something went wrong. Please try again.');
      }
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content || content.trim().length === 0) {
      return "I'm here. Could you say that again? Sometimes I need a second try.";
    }

    return content;
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error('Network error. Please check your connection and try again.');
  }
}

export async function veniceTranscribe(audioBuffer: Buffer, filename: string = 'recording.webm', model: string = 'nvidia/parakeet-tdt-0.6b-v3'): Promise<string> {
  if (!VENICE_API_KEY) {
    throw new Error('Transcription unavailable — API key not configured.');
  }

  const formData = new FormData();
  formData.append('file', new Blob([new Uint8Array(audioBuffer)]), filename);
  formData.append('model', model);
  formData.append('response_format', 'json');

  const response = await fetch(`${VENICE_BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${VENICE_API_KEY}` },
    body: formData,
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('Venice transcription error:', response.status, error);

    // Fallback to Whisper if the selected model fails
    if (model !== 'openai/whisper-large-v3') {
      console.log('Retrying transcription with Whisper fallback...');
      return veniceTranscribe(audioBuffer, filename, 'openai/whisper-large-v3');
    }

    throw new Error(`Transcription failed: ${response.status}`);
  }

  const data = await response.json();
  return data.text || '';
}

export async function veniceTTS(text: string, voice: string = 'ara'): Promise<ArrayBuffer> {
  if (!VENICE_API_KEY) {
    throw new Error('TTS unavailable — API key not configured.');
  }

  const response = await fetch(`${VENICE_BASE}/audio/speech`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${VENICE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'tts-xai-v1',
      input: text,
      voice: voice,
      response_format: 'mp3',
      speed: 1.0,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('Venice TTS error:', response.status, error);
    throw new Error(`TTS failed: ${response.status}`);
  }

  return response.arrayBuffer();
}

// Extract structured thought record fields from conversation messages
export function extractFields(messages: { role: string; content: string }[]): {
  situation?: string;
  emotions?: string;
  physicalSensations?: string;
  thoughts?: string;
  behaviors?: string;
} {
  const fields: Record<string, string> = {};
  const allText = messages.map(m => m.content).join('\n');

  const fieldRegex = /\[FIELD:\s*(situation|emotions|physical|thoughts|behaviors)\s*\|\s*([^\]]+)\]/gi;
  let match;
  while ((match = fieldRegex.exec(allText)) !== null) {
    const pillar = match[1].toLowerCase();
    const summary = match[2].trim();
    if (pillar === 'physical') {
      fields['physicalSensations'] = summary;
    } else {
      fields[pillar] = summary;
    }
  }

  return {
    situation: fields.situation,
    emotions: fields.emotions,
    physicalSensations: fields.physicalSensations,
    thoughts: fields.thoughts,
    behaviors: fields.behaviors,
  };
}