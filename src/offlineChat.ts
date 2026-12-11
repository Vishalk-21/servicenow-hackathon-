import type {Intent} from './data';

const patterns: Record<Intent, RegExp> = {
  academic_support: /\b(?:stud(?:y|ies)|academic\w*|coursework|concentrat\w*|exams?|padhai|parhai)\b|पढ़ाई|पढाई|परीक्षा/i,
  financial_support: /\b(?:fees?|money|financ\w*|scholarship\w*|paise|paisa)\b|फ़ीस|फीस|शुल्क|पैसे|आर्थिक/i,
  mental_wellbeing: /\b(?:overwhelm\w*|stress\w*|anxious|emotional|wellbeing|tension)\b|तनाव|घबराहट/i,
  physical_health: /\b(?:physical health|doctor\w*|pain)\b|डॉक्टर|दर्द/i,
  accommodation_support: /\b(?:accommodat\w*|hostels?|housing|roommates?)\b|हॉस्टल|छात्रावास/i,
  student_welfare: /\b(?:welfare|social issues)\b|छात्र कल्याण/i,
  career_guidance: /\b(?:careers?|internships?|placements?)\b|करियर|इंटर्नशिप/i,
  accessibility_support: /\b(?:accessibility|disabilit\w*)\b|दिव्यांग|सुगम्यता/i,
  international_student_support: /\b(?:visas?|international student)\b|वीज़ा|वीजा|अंतरराष्ट्रीय छात्र/i,
  administrative_support: /\b(?:transcripts?|enrolment|enrollment|student records)\b|नामांकन/i,
};

export function immediateSupport(message: string) {
  return /not feel safe|not safe|unsafe|immediate help|hurt myself|खुद को नुकसान|सुरक्षित नहीं|khud ko nuksan/i.test(message);
}

export function offlineChat(message: string) {
  const urgent = immediateSupport(message);
  const intents = urgent ? [] : (Object.keys(patterns) as Intent[]).filter(intent => patterns[intent].test(message));
  const hindi = /[\u0900-\u097f]/.test(message);
  const hinglish = /\b(?:mujhe|meri|mere|nahi|chahiye|batao|padhai|paise)\b/i.test(message);
  let reply: string;
  if (hindi) {
    reply = urgent ? 'कृपया तुरंत मानव सहायता लें। आपकी ओर से किसी से संपर्क नहीं किया गया है।'
      : intents.length ? 'मैंने कुछ सहायता श्रेणियाँ सुझाई हैं। उन्हें जाँचें और सही होने पर आगे बढ़ें।'
      : 'मैं विश्वविद्यालय की सहायता सेवाएँ ढूँढने में मदद कर सकता हूँ। क्या आपको फीस, पढ़ाई, आवास या किसी और विषय में मदद चाहिए?';
  } else if (hinglish) {
    reply = urgent ? 'Abhi kisi insaan se madad lein. Aapki taraf se kisi ko contact nahi kiya gaya hai.'
      : intents.length ? 'Maine kuch support categories suggest ki hain. Unhe check karein, phir recommendations dekhein.'
      : 'Main university support dhoondhne mein madad kar sakta hoon. Kya fees, padhai, hostel ya kisi aur cheez mein madad chahiye?';
  } else {
    reply = urgent ? 'Please use the immediate human support options. CareBridge has not contacted anyone on your behalf.'
      : intents.length ? 'I found some possible support categories. Check or edit them, then open Recommendations.'
      : 'I can help you find university support. Would you like help with fees, studies, housing, wellbeing, or another student concern?';
  }
  return {reply, intents, urgent};
}
