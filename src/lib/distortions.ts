// Cognitive Traps — Based on CBT Unhelpful Thinking Styles (PsychologyTools)
// Each trap includes: definition, example, and emoji for display

export interface CognitiveTrap {
  id: string
  label: string
  emoji: string
  shortDesc: string
  fullDesc: string
  example: string
  reframePrompt: string
}

export const COGNITIVE_TRAPS: CognitiveTrap[] = [
  {
    id: 'all-or-nothing',
    label: 'All-or-Nothing Thinking',
    emoji: '⚫',
    shortDesc: 'Seeing things in black and white',
    fullDesc: 'Sometimes called "black and white thinking". If I\'m not perfect, I have failed. Either I do it right or not at all. No middle ground or shades of gray.',
    example: '"I got one question wrong on the test, so I\'m a total failure."',
    reframePrompt: 'Look for the middle ground. Ask: "What would a balanced view include?"',
  },
  {
    id: 'mental-filter',
    label: 'Mental Filter',
    emoji: '🔍',
    shortDesc: 'Only noticing certain types of evidence',
    fullDesc: 'Paying attention only to certain types of evidence — usually the negative. Noticing our failures but not seeing our successes. Like wearing dark glasses that only let the bad stuff through.',
    example: '"Nine people complimented me but one criticized me — I must be terrible at this."',
    reframePrompt: 'Broaden the filter. Ask: "What evidence am I ignoring on the other side?"',
  },
  {
    id: 'jumping-to-conclusions',
    label: 'Jumping to Conclusions',
    emoji: '🎯',
    shortDesc: 'Mind reading or fortune telling',
    fullDesc: 'Two key types: Mind reading (imagining we know what others are thinking) and Fortune telling (predicting the future). Making negative assumptions without evidence.',
    example: '"They didn\'t text back — they must be angry with me." (mind reading) or "This interview will go badly." (fortune telling)',
    reframePrompt: 'Ask: "What evidence do I actually have?" and "What are other possible explanations?"',
  },
  {
    id: 'emotional-reasoning',
    label: 'Emotional Reasoning',
    emoji: '💊',
    shortDesc: 'Assuming feelings equal facts',
    fullDesc: 'Assuming that because we feel a certain way, what we think must be true. "I feel embarrassed, so I must be an idiot." Feelings are real but they\'re not always facts.',
    example: '"I feel anxious about flying, so flying must be dangerous."',
    reframePrompt: 'Ask: "Is this a feeling or a fact? What would I tell a friend who felt this way?"',
  },
  {
    id: 'labelling',
    label: 'Labelling',
    emoji: '🏷️',
    shortDesc: 'Attaching fixed labels to yourself or others',
    fullDesc: 'Assigning global, fixed labels to ourselves or other people. "I\'m a loser." "They\'re an idiot." These labels are extreme and reductionist — they ignore complexity and context.',
    example: '"I made a mistake at work — I\'m completely useless."',
    reframePrompt: 'Replace the label with a specific behavior. Ask: "What exactly happened, without the label?"',
  },
  {
    id: 'should-statements',
    label: 'Should Statements',
    emoji: '📋',
    shortDesc: 'Rigid rules about how things must be',
    fullDesc: 'Using critical words like "should", "must", or "ought" can make us feel guilty, or like we have already failed. When applied to others, the result is often frustration and resentment.',
    example: '"I should be able to handle this without help." or "They should know how I feel."',
    reframePrompt: 'Replace "should" with "I\'d prefer" or "It would be helpful if..." Ask: "Is this a realistic expectation?"',
  },
  {
    id: 'overgeneralisation',
    label: 'Overgeneralisation',
    emoji: '🔁',
    shortDesc: 'Drawing broad conclusions from a single event',
    fullDesc: 'Seeing a pattern based upon a single event, or being overly broad in the conclusions we draw. "Everything always goes wrong." "Nothing good ever happens." Keywords like "always" and "never" are common.',
    example: '"I failed this exam — I always fail at everything."',
    reframePrompt: 'Look for exceptions. Ask: "Is this really always/never, or just sometimes?"',
  },
  {
    id: 'disqualifying-positive',
    label: 'Disqualifying the Positive',
    emoji: '🚫',
    shortDesc: 'Discounting good things that happened',
    fullDesc: 'Discounting the good things that have happened or that you have done for some reason or another. "That doesn\'t count." Rejecting positive experiences by insisting they "don\'t count" for some reason.',
    example: '"They only complimented me to be nice — it doesn\'t really mean I\'m good."',
    reframePrompt: 'Ask: "What if this positive thing is genuine? What would it mean if I let it count?"',
  },
  {
    id: 'magnification',
    label: 'Magnification & Minimisation',
    emoji: '🔬',
    shortDesc: 'Blowing things out of proportion or shrinking them',
    fullDesc: 'Blowing things out of proportion (catastrophising), or inappropriately shrinking something to make it seem less important. The "binocular trick" — looking through one end makes things look huge, the other makes them look tiny.',
    example: '"This mistake is going to ruin my entire career!" (magnification) or "It\'s no big deal that I helped — anyone would have." (minimisation)',
    reframePrompt: 'Ask: "On a scale of 1-10, how big is this really? What would I say to a friend in this situation?"',
  },
  {
    id: 'personalisation',
    label: 'Personalisation',
    emoji: '🪞',
    shortDesc: 'Blaming yourself for things outside your control',
    fullDesc: 'Blaming yourself or taking responsibility for something that wasn\'t completely your fault. Conversely, blaming other people for something that was your fault. Taking things personally that may not be about you at all.',
    example: '"My friend seemed distant — they must be upset with me." (self-blame) or "The project failed because my team didn\'t work hard enough." (other-blame)',
    reframePrompt: 'Ask: "What part is mine and what part isn\'t? What factors besides me contributed to this?"',
  },
]

export const TRAP_MAP = Object.fromEntries(COGNITIVE_TRAPS.map(t => [t.id, t]))

export function getTrapById(id: string): CognitiveTrap | undefined {
  return TRAP_MAP[id]
}

export function findTrapsInText(text: string): CognitiveTrap[] {
  const lower = text.toLowerCase()
  return COGNITIVE_TRAPS.filter(trap => {
    // Check for trap keywords in text
    const keywords: Record<string, string[]> = {
      'all-or-nothing': ['always', 'never', 'completely', 'total', 'failure', 'perfect', 'either', 'or'],
      'mental-filter': ['only see', 'can\'t see anything good', 'nothing good', 'focus on the bad'],
      'jumping-to-conclusions': ['must think', 'probably thinks', 'going to happen', 'i bet they', 'they\'ll definitely'],
      'emotional-reasoning': ['feel like', 'i feel so', 'feels true', 'gut feeling'],
      'labelling': ['i\'m a', 'they\'re a', 'loser', 'idiot', 'stupid', 'useless', 'failure'],
      'should-statements': ['should', 'must', 'ought to', 'have to'],
      'overgeneralisation': ['everything', 'nothing', 'always', 'never', 'every time', 'no one'],
      'disqualifying-positive': ['doesn\'t count', 'that\'s not', 'just', 'anyone would', 'doesn\'t matter'],
      'magnification': ['worst', 'terrible', 'catastrophe', 'ruin', 'disaster', 'end of the world', 'huge deal'],
      'personalisation': ['my fault', 'because of me', 'i caused', 'they\'re mad at me', 'blame myself'],
    }
    const trapKeywords = keywords[trap.id] || []
    const matches = trapKeywords.filter(kw => lower.includes(kw))
    // Require at least 2 keyword matches to reduce false positives
    return matches.length >= 2
  })
}