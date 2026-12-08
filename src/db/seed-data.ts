import type {
  LessonBlock,
  QuizQuestion,
  RedFlagIndicator,
  SimulationBodyBlock,
  ReflectionQuestion,
} from './schema.ts';

export const SEED_PROGRAMMES = [
  {
    slug: 'foundation-30-day',
    title: '30-Day Phishing Awareness Foundations',
    description:
      'Essential daily verification reflexes covering sender identity, link reading, urgency pressure, attachments, and safe reporting.',
    durationDays: 30,
    minAssessmentScore: 80,
    requiredLessonsCount: 5,
    requiredSimReflections: 1,
  },
  {
    slug: 'workplace-60-day',
    title: '60-Day Workplace Defence Track',
    description:
      'Extended programme adding invoice and payment fraud verification, executive impersonation, credential hygiene, and MFA prompt safety.',
    durationDays: 60,
    minAssessmentScore: 80,
    requiredLessonsCount: 8,
    requiredSimReflections: 2,
  },
  {
    slug: 'champion-90-day',
    title: '90-Day Security Habit Mastery',
    description:
      'Complete behavioural programme across all 10 phishing vectors with spaced-repetition refreshers and full competency examination.',
    durationDays: 90,
    minAssessmentScore: 85,
    requiredLessonsCount: 10,
    requiredSimReflections: 3,
  },
];

export interface SeedLesson {
  slug: string;
  title: string;
  topicKey: string;
  difficulty: 'foundation' | 'intermediate' | 'applied';
  summary: string;
  estimatedMinutes: number;
  isRequired: boolean;
  sortOrder: number;
  contentBlocks: LessonBlock[];
  checkpointQuiz: QuizQuestion[];
}

export const SEED_LESSONS: SeedLesson[] = [
  {
    slug: 'sender-verification-basics',
    title: 'Look Past the Display Name',
    topicKey: 'sender_verification',
    difficulty: 'foundation',
    summary: 'How to verify the actual sending domain, spot character swaps, and inspect reply-to mismatches.',
    estimatedMinutes: 4,
    isRequired: true,
    sortOrder: 1,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Why display names are easy to mimic',
      },
      {
        type: 'paragraph',
        body: 'Anyone can type a colleague’s name or "IT Helpdesk" into the display-name field of an email client. On mobile phones especially, the real address is often collapsed behind a single tap.',
      },
      {
        type: 'checklist',
        title: 'Three-second sender check',
        items: [
          'Tap or hover on the sender name to reveal the full address after the @ symbol.',
          'Watch for subtle character substitutions (such as "rn" instead of "m" or "1" instead of "l").',
          'Check whether Reply-To points to a different domain than the claimed organisation.',
        ],
      },
      {
        type: 'callout',
        tone: 'positive',
        title: 'Constructive habit',
        body: 'Pausing three seconds to expand the sender header on mobile stops a large share of impersonation attempts before you even read the link.',
      },
    ],
    checkpointQuiz: [
      {
        id: 'sv-1',
        topicKey: 'sender_verification',
        prompt: 'An email displays "Payroll Team" on your phone, and tapping reveals "payroll@acme-portal-help.example". What matters most?',
        options: [
          'The display name matches your internal department.',
          'The domain after the @ symbol does not match your official company domain.',
          'The email arrived during normal working hours.',
        ],
        correctIndex: 1,
        explanation: 'Display names can be set to anything; always verify the actual domain after the @ symbol.',
      },
      {
        id: 'sv-2',
        topicKey: 'sender_verification',
        prompt: 'What does a different Reply-To address on an unexpected billing message indicate?',
        options: [
          'A standard security improvement.',
          'A clue that replies may route to an external party rather than the stated sender.',
          'That the attachment has already been scanned.',
        ],
        correctIndex: 1,
        explanation: 'Mismatched Reply-To headers deserve second-channel verification before replying or sharing records.',
      },
    ],
  },
  {
    slug: 'reading-suspicious-urls',
    title: 'Reading Links from Right to Left',
    topicKey: 'suspicious_urls',
    difficulty: 'foundation',
    summary: 'Distinguish the true registered domain from misleading subdomains, paths, and lookalike endings.',
    estimatedMinutes: 5,
    isRequired: true,
    sortOrder: 2,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Subdomains can contain any brand word',
      },
      {
        type: 'paragraph',
        body: 'To read a web address accurately, find the first single slash after https:// and read immediately to the left. Everything further left is merely a subdomain controlled by whoever owns that root domain.',
      },
      {
        type: 'example',
        title: 'Compare these two structures',
        body: 'docs.company.example/q3-budget → Owned by company.example.\ncompany-docs.share-verify.example/login → Owned by share-verify.example, NOT company.example.',
      },
      {
        type: 'checklist',
        title: 'Safer link practices',
        items: [
          'Hover (desktop) or press-and-hold (mobile) to inspect the destination before opening.',
          'Remember that HTTPS padlock icons only mean encrypted transit—not that a site is trustworthy.',
          'When in doubt, open your saved bookmark directly instead of tapping an emailed button.',
        ],
      },
    ],
    checkpointQuiz: [
      {
        id: 'url-1',
        topicKey: 'suspicious_urls',
        prompt: 'In "https://hr.company.com.verify-portal.example/sign-in", which domain actually hosts the page?',
        options: ['company.com', 'hr.company.com', 'verify-portal.example'],
        correctIndex: 2,
        explanation: 'The registered domain sits right before the first single slash after the protocol: verify-portal.example.',
      },
      {
        id: 'url-2',
        topicKey: 'suspicious_urls',
        prompt: 'Does an HTTPS padlock guarantee a login page is legitimate?',
        options: [
          'Yes, only verified businesses can use HTTPS.',
          'No, HTTPS only encrypts the connection in transit.',
          'Yes, if the page shows a familiar logo.',
        ],
        correctIndex: 1,
        explanation: 'Attackers routinely obtain valid TLS certificates for lookalike domains; verify the domain name itself.',
      },
    ],
  },
  {
    slug: 'spotting-unexpected-urgency',
    title: 'Cooling Down Artificial Urgency',
    topicKey: 'unexpected_urgency',
    difficulty: 'foundation',
    summary: 'Recognise time-pressure tactics designed to rush your judgement and skip normal verification.',
    estimatedMinutes: 4,
    isRequired: true,
    sortOrder: 3,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Why attackers rush you',
      },
      {
        type: 'paragraph',
        body: 'Urgency narrows attention. Messages warning that your account will be deactivated in 30 minutes, a parcel will be returned today, or a manager is waiting on a meeting call are engineered to make you act before checking.',
      },
      {
        type: 'checklist',
        title: 'High-pressure cues to notice',
        items: [
          'Short countdowns ("within 2 hours", "final notice before lock").',
          'Secrecy requests ("handle discreetly, do not mention to others").',
          'Threats of penalties, missed pay, or service cutoff paired with a single quick link.',
        ],
      },
    ],
    checkpointQuiz: [
      {
        id: 'urg-1',
        topicKey: 'unexpected_urgency',
        prompt: 'You receive an urgent message threatening account suspension in 15 minutes unless you click immediately. What is the safest first step?',
        options: [
          'Click quickly so you are not locked out during work.',
          'Pause and verify account status directly inside the official app or with IT.',
          'Reply asking if the deadline can be extended.',
        ],
        correctIndex: 1,
        explanation: 'Legitimate security notifications can always be checked independently through official channels.',
      },
    ],
  },
  {
    slug: 'safe-attachment-handling',
    title: 'Evaluating Unexpected Attachments',
    topicKey: 'attachments',
    difficulty: 'foundation',
    summary: 'Identify risky file types, double extensions, HTML attachments, and macro prompts.',
    estimatedMinutes: 5,
    isRequired: true,
    sortOrder: 4,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Not every invoice PDF is a PDF',
      },
      {
        type: 'paragraph',
        body: 'Unexpected archives (.zip, .iso), HTML files (.html), executables, or Office documents asking you to "Enable Content" or "Enable Macros" can run hidden scripts or render fake sign-in forms offline.',
      },
      {
        type: 'checklist',
        title: 'Before opening an attachment',
        items: [
          'Confirm you were expecting that document from that sender.',
          'Check the final file extension (e.g. "invoice.pdf.html" is a web page, not a PDF).',
          'Never enable macros just to read a standard receipt, CV, or delivery slip.',
        ],
      },
    ],
    checkpointQuiz: [
      {
        id: 'att-1',
        topicKey: 'attachments',
        prompt: 'A document named "remittance_advice.pdf.html" arrives from an unknown sender. What kind of file is it?',
        options: ['A standard Adobe PDF', 'An HTML web page file', 'A compressed audio clip'],
        correctIndex: 1,
        explanation: 'Operating systems use the rightmost extension (.html). HTML attachments often mimic login pages.',
      },
    ],
  },
  {
    slug: 'reporting-suspicious-messages',
    title: 'Reporting Early Protects Everyone',
    topicKey: 'reporting_habits',
    difficulty: 'foundation',
    summary: 'Why reporting beats silently deleting—and how fast escalation shields your whole team.',
    estimatedMinutes: 3,
    isRequired: true,
    sortOrder: 5,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Deleting only protects one inbox',
      },
      {
        type: 'paragraph',
        body: 'When an unusual email hits your inbox, colleagues in finance, operations, or HR often received the same wave. Reporting it lets security teams warn others and block lookalike domains within minutes.',
      },
      {
        type: 'callout',
        tone: 'positive',
        title: 'No penalty for cautious reports',
        body: 'Reporting a benign email that simply looked unusual is always welcome. Reporting an exercise link after clicking is also helpful—transparency lowers real-world risk.',
      },
    ],
    checkpointQuiz: [
      {
        id: 'rep-1',
        topicKey: 'reporting_habits',
        prompt: 'Why is reporting a suspicious email better than just deleting it?',
        options: [
          'Reporting shares evidence with security teams so colleagues can also be protected.',
          'Deleting an email automatically sends a reply to the sender.',
          'There is no practical difference.',
        ],
        correctIndex: 0,
        explanation: 'One rapid report can help remove the same phishing wave from dozens of teammates’ inboxes.',
      },
    ],
  },
  {
    slug: 'impersonation-and-tone-shifts',
    title: 'Recognising Impersonation & Tone Shifts',
    topicKey: 'impersonation',
    difficulty: 'intermediate',
    summary: 'Detect subtle leadership, HR, and vendor impersonation cues in everyday work requests.',
    estimatedMinutes: 5,
    isRequired: true,
    sortOrder: 6,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Familiar names, unfamiliar workflows',
      },
      {
        type: 'paragraph',
        body: 'Impersonation attempts often rely on publicly visible roles (LinkedIn titles, conference speakers, new hires). The message asks you to bypass standard process because the sender is travelling or "in a board meeting".',
      },
      {
        type: 'checklist',
        title: 'Process-based verification cues',
        items: [
          'Does this request skip your normal approval channel or ticketing tool?',
          'Is the sender using a personal webmail account instead of their work address?',
          'Does the message push you to switch straight to SMS or WhatsApp?',
        ],
      },
    ],
    checkpointQuiz: [
      {
        id: 'imp-1',
        topicKey: 'impersonation',
        prompt: 'An email claiming to be your director asks you to bypass approval because they are boarding a flight. What should you do?',
        options: [
          'Follow the exception to be helpful.',
          'Confirm via an established internal channel or trusted directory number.',
          'Reply to the same email asking for confirmation.',
        ],
        correctIndex: 1,
        explanation: 'Always confirm unusual requests using a separate, previously known contact channel.',
      },
    ],
  },
  {
    slug: 'credential-request-hygiene',
    title: 'Spotting Deceptive Credential Prompts',
    topicKey: 'credential_requests',
    difficulty: 'intermediate',
    summary: 'Know when sign-in prompts are unexpected and why password managers help block lookalikes.',
    estimatedMinutes: 5,
    isRequired: true,
    sortOrder: 7,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Verify before typing your password',
      },
      {
        type: 'paragraph',
        body: 'Viewing a routine shared spreadsheet, parcel tracking update, or calendar invite should not unexpectedly ask you to re-enter your email password on an unfamiliar domain.',
      },
      {
        type: 'checklist',
        title: 'Everyday credential safeguards',
        items: [
          'Use a reputable password manager—if it refuses to autofill, check the exact domain immediately.',
          'Never reuse your work email password on external websites.',
          'IT and legitimate support teams will never ask for your password by email or chat.',
        ],
      },
    ],
    checkpointQuiz: [
      {
        id: 'cred-1',
        topicKey: 'credential_requests',
        prompt: 'Your password manager normally autofills your work login, but suddenly shows no matching entry after you clicked an email link. Why might that happen?',
        options: [
          'The page may be hosted on a different, lookalike domain.',
          'Your browser deleted your passwords for speed.',
          'You should manually copy and paste your password anyway.',
        ],
        correctIndex: 0,
        explanation: 'Password managers match exact domains—missing autofill is a valuable warning signal to stop and inspect the URL.',
      },
    ],
  },
  {
    slug: 'payment-and-invoice-fraud',
    title: 'Guarding Against Payment & Bank-Change Fraud',
    topicKey: 'payment_fraud',
    difficulty: 'intermediate',
    summary: 'Protect funds from vendor bank-account swap emails and forged payment notifications.',
    estimatedMinutes: 6,
    isRequired: true,
    sortOrder: 8,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Bank detail changes always require a call-back',
      },
      {
        type: 'paragraph',
        body: 'In Business Email Compromise (BEC), even a real vendor email thread can be hijacked to send "updated bank account details" right before settlement day.',
      },
      {
        type: 'checklist',
        title: 'Dual-channel payment verification',
        items: [
          'Call the vendor using a trusted phone number already stored in your ERP/directory—never the new number inside the email.',
          'Require second-person sign-off for any beneficiary bank change.',
          'Treat unexpected "failed payment / update account now" notices with extra scrutiny.',
        ],
      },
    ],
    checkpointQuiz: [
      {
        id: 'pay-1',
        topicKey: 'payment_fraud',
        prompt: 'A known supplier emails new bank details with a signature phone number to verify. Which number should you call?',
        options: [
          'The phone number printed inside the new email.',
          'The verified phone number already saved in your vendor master record.',
          'No call is needed if the invoice PDF looks familiar.',
        ],
        correctIndex: 1,
        explanation: 'A compromised email or spoofed message will include the attacker’s phone number. Use an independent record on file.',
      },
    ],
  },
  {
    slug: 'defending-against-mfa-fatigue',
    title: 'Handling MFA Fatigue & Prompt Bombing',
    topicKey: 'mfa_fatigue',
    difficulty: 'applied',
    summary: 'Stay calm when unsolicited verification prompts or one-time codes arrive unexpectedly.',
    estimatedMinutes: 4,
    isRequired: true,
    sortOrder: 9,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Repeated push prompts mean someone may have your password',
      },
      {
        type: 'paragraph',
        body: 'When an attacker has a valid password, they may send repeated MFA push notifications late at night hoping you tap "Approve" out of frustration—or impersonate IT asking you to read back a 6-digit code.',
      },
      {
        type: 'checklist',
        title: 'Exact response steps',
        items: [
          'Never approve an MFA prompt you did not personally initiate seconds earlier.',
          'Deny the request and notify IT/security promptly.',
          'Change your password once confirmed, because the prompt suggests credential exposure.',
        ],
      },
    ],
    checkpointQuiz: [
      {
        id: 'mfa-1',
        topicKey: 'mfa_fatigue',
        prompt: 'You receive four authenticator approval prompts while away from your computer. What is the right action?',
        options: [
          'Approve one so the notifications stop.',
          'Deny the prompts, report to security, and update your password.',
          'Share the 6-digit code if someone texts claiming to be IT.',
        ],
        correctIndex: 1,
        explanation: 'Unsolicited MFA requests are a strong sign to deny, report, and rotate your password immediately.',
      },
    ],
  },
  {
    slug: 'building-safe-verification-habits',
    title: 'Building Everyday Verification Reflexes',
    topicKey: 'safe_verification',
    difficulty: 'applied',
    summary: 'Turn pause-verify-report into an effortless three-step workflow across desktop and mobile.',
    estimatedMinutes: 4,
    isRequired: true,
    sortOrder: 10,
    contentBlocks: [
      {
        type: 'heading',
        title: 'Systems beat willpower',
      },
      {
        type: 'paragraph',
        body: 'Nobody stays hyper-alert on every email during a busy Friday afternoon. Reliable habits use simple defaults: bookmarks for critical apps, second-channel checks for money or access changes, and fast reporting without hesitation.',
      },
      {
        type: 'checklist',
        title: 'The Pause → Verify → Report loop',
        items: [
          'Pause whenever a message combines emotion (urgency/fear/reward) with an action.',
          'Verify using an independent path (bookmark, official app, known colleague contact).',
          'Report questionable messages so security habits reinforce the whole team.',
        ],
      },
    ],
    checkpointQuiz: [
      {
        id: 'ver-1',
        topicKey: 'safe_verification',
        prompt: 'Which combination best signals it is time to Pause and Verify out-of-band?',
        options: [
          'A scheduled weekly newsletter from a verified colleague.',
          'An unexpected request involving urgency, money, files, or account access.',
          'A calendar reminder you created yourself.',
        ],
        correctIndex: 1,
        explanation: 'Unexpected action + pressure or sensitive impact (money, files, access) is the prime trigger for independent verification.',
      },
    ],
  },
];

export interface SeedTemplate {
  slug: string;
  title: string;
  category: string;
  topicKey: string;
  difficulty: 'foundation' | 'intermediate' | 'applied';
  senderDisplayName: string;
  senderAddressPreview: string;
  subjectLine: string;
  previewSnippet: string;
  bodyBlocks: SimulationBodyBlock[];
  redFlags: RedFlagIndicator[];
  whyScrutinyMatters: string;
  verificationSteps: string[];
  saferAlternatives: string[];
  reflectionQuestion: ReflectionQuestion;
}

export const SEED_TEMPLATES: SeedTemplate[] = [
  {
    slug: 'shared-q3-budget-folder',
    title: 'Shared Document Notification — Q3 Budget Summary',
    category: 'doc_share',
    topicKey: 'suspicious_urls',
    difficulty: 'foundation',
    senderDisplayName: 'CloudDocs Share Service',
    senderAddressPreview: 'noreply@docs-share-review.training.example',
    subjectLine: 'Shared with you: Q3_Budget_Adjustments_Final (Expires today)',
    previewSnippet: 'Operations Finance shared a restricted folder with your account for review before 17:00.',
    bodyBlocks: [
      { type: 'greeting', text: 'Hello Team Member,', flagId: 'rf-greeting' },
      {
        type: 'paragraph',
        text: 'Operations Finance has shared "Q3_Budget_Adjustments_Final" with your inbox. Because this draft contains provisional allocations, temporary viewing access will expire today at 17:00.',
        flagId: 'rf-urgency',
      },
      {
        type: 'cta',
        text: 'Open Shared Document',
        flagId: 'rf-link',
        displayUrl: 'https://company-docs.share-review.training.example/view/q3-budget',
      },
      {
        type: 'meta',
        text: 'Reference ID: DOC-44918 · Automatic sharing notice',
      },
      { type: 'signature', text: 'CloudDocs Notification Desk' },
    ],
    redFlags: [
      {
        id: 'rf-sender',
        label: 'External lookalike sender domain',
        targetPart: 'sender',
        highlightedText: 'noreply@docs-share-review.training.example',
        explanation: 'The display name looks like a standard file-sharing notice, but the domain after @ is an unfamiliar external address.',
        howToVerify: 'Compare the domain against the official document platform your organisation actually uses.',
      },
      {
        id: 'rf-greeting',
        label: 'Generic greeting & unnamed colleague',
        targetPart: 'greeting',
        highlightedText: 'Hello Team Member,',
        explanation: 'Real file shares usually identify the exact person who shared the file and reference a project you expect.',
        howToVerify: 'Ask yourself whether anyone in Finance mentioned sharing a budget file today.',
      },
      {
        id: 'rf-urgency',
        label: 'Artificial expiry deadline',
        targetPart: 'urgency',
        highlightedText: 'expire today at 17:00',
        explanation: 'Short expiry timers create pressure so you open the link before confirming the sender.',
        howToVerify: 'Normal internal documents can always be located inside your shared drive portal directly.',
      },
      {
        id: 'rf-link',
        label: 'Misleading subdomain URL',
        targetPart: 'link',
        highlightedText: 'company-docs.share-review.training.example',
        explanation: '"company-docs" is only a subdomain; the actual root domain is share-review.training.example.',
        howToVerify: 'Hover or long-press links and read right-to-left before the first single slash.',
      },
    ],
    whyScrutinyMatters:
      'Document-sharing notifications are among the most common everyday workplace lures because employees legitimately collaborate on spreadsheets and policies every day.',
    verificationSteps: [
      'Inspect the full sender address instead of trusting "CloudDocs Share Service".',
      'Read the destination domain right before the first single slash.',
      'Open your official shared drive bookmark directly and check the "Shared with me" list.',
    ],
    saferAlternatives: [
      'Message the Finance colleague in your known workplace chat tool to verify they shared a file.',
      'Use the Report Suspicious action so your security team can review unexpected share alerts.',
    ],
    reflectionQuestion: {
      prompt: 'What is the safest way to check if "Q3_Budget_Adjustments_Final" was genuinely shared with you?',
      options: [
        'Click the button in the email before 17:00 so access does not expire.',
        'Open your official shared drive directly from a saved bookmark and check "Shared with me".',
        'Reply to the noreply address asking who sent the file.',
      ],
      correctIndex: 1,
      explanation: 'Navigating directly via your trusted bookmark avoids lookalike domains completely while still letting you view real files.',
    },
  },
  {
    slug: 'parcel-delivery-address-hold',
    title: 'Delivery Update — Courier Address Confirmation',
    category: 'delivery',
    topicKey: 'unexpected_urgency',
    difficulty: 'foundation',
    senderDisplayName: 'SwiftRoute Courier Desk',
    senderAddressPreview: 'dispatch@swiftroute-parcel-hold.training.example',
    subjectLine: 'Delivery held: Confirm dispatch details within 24 hours',
    previewSnippet: 'Shipment #SR-88219 could not be routed due to an incomplete reception note.',
    bodyBlocks: [
      { type: 'greeting', text: 'Dear Recipient,' },
      {
        type: 'paragraph',
        text: 'Attempted dispatch for parcel #SR-88219 was paused because your building desk code appears incomplete. Items unconfirmed within 24 hours are automatically returned to depot with a storage fee.',
        flagId: 'rf-del-urgency',
      },
      {
        type: 'cta',
        text: 'Confirm Delivery Slot',
        flagId: 'rf-del-link',
        displayUrl: 'https://track.swiftroute-parcel-hold.training.example/slot/88219',
      },
      { type: 'signature', text: 'Automated Dispatch Notifications' },
    ],
    redFlags: [
      {
        id: 'rf-del-sender',
        label: 'Hyphenated unfamiliar courier domain',
        targetPart: 'sender',
        highlightedText: 'swiftroute-parcel-hold.training.example',
        explanation: 'Extra words like "-parcel-hold" are frequently added to lookalike domains created for delivery lures.',
        howToVerify: 'Check whether you actually ordered a parcel through this courier.',
      },
      {
        id: 'rf-del-urgency',
        label: 'Return & fee threat inside 24 hours',
        targetPart: 'urgency',
        highlightedText: 'within 24 hours are automatically returned to depot with a storage fee',
        explanation: 'Combining a short deadline with a surprise fee triggers hasty clicks.',
        howToVerify: 'Look up your order inside the merchant app or official courier website directly.',
      },
      {
        id: 'rf-del-link',
        label: 'Unverified tracking link',
        targetPart: 'link',
        highlightedText: 'track.swiftroute-parcel-hold.training.example',
        explanation: 'Tracking buttons in unsolicited emails often point to deceptive address or fee pages.',
        howToVerify: 'Type the tracking number yourself on the courier’s known homepage.',
      },
    ],
    whyScrutinyMatters:
      'Delivery notifications blend personal and workplace habits—almost everyone is waiting on a package at some point, making unexpected tracking alerts easy to open on mobile.',
    verificationSteps: [
      'Confirm whether the tracking number appears in a previous order receipt.',
      'Check the merchant portal or reception desk before following emailed courier links.',
    ],
    saferAlternatives: [
      'Copy the tracking reference and search it on the courier’s official site.',
      'Report unexpected courier fee notices received at your work address.',
    ],
    reflectionQuestion: {
      prompt: 'Which detail in this delivery notice is a classic urgency tactic?',
      options: [
        'Including a tracking reference number.',
        'Threatening return to depot and a storage fee unless confirmed in 24 hours.',
        'Mentioning a building reception desk.',
      ],
      correctIndex: 1,
      explanation: 'Artificial return deadlines paired with extra fee warnings push readers to click before verifying an actual order.',
    },
  },
  {
    slug: 'account-mailbox-quota-verify',
    title: 'Account Verification — Mailbox Quota Notice',
    category: 'account_verify',
    topicKey: 'credential_requests',
    difficulty: 'foundation',
    senderDisplayName: 'Mail Storage Admin',
    senderAddressPreview: 'quota-alerts@mail-status-sync.training.example',
    subjectLine: 'Final Reminder: Inbox at 99% — Verify account to keep receiving mail',
    previewSnippet: 'Incoming messages may be deferred until your mailbox session is confirmed.',
    bodyBlocks: [
      { type: 'greeting', text: 'Attention User,' },
      {
        type: 'paragraph',
        text: 'Your work mailbox has reached 99.4% of its allocated limit. Confirm your active mailbox status immediately to expand storage and prevent incoming message rejection.',
        flagId: 'rf-acc-req',
      },
      {
        type: 'cta',
        text: 'Verify Mailbox Status',
        flagId: 'rf-acc-link',
        displayUrl: 'https://webmail.mail-status-sync.training.example/expand',
      },
      { type: 'signature', text: 'System Messaging Centre' },
    ],
    redFlags: [
      {
        id: 'rf-acc-sender',
        label: 'External sender claiming to be internal IT',
        targetPart: 'sender',
        highlightedText: 'mail-status-sync.training.example',
        explanation: 'Internal IT storage alerts come from your verified company domain or built-in app banner.',
        howToVerify: 'Check your mailbox storage bar inside your email settings directly.',
      },
      {
        id: 'rf-acc-req',
        label: 'Fear of missing incoming emails',
        targetPart: 'request',
        highlightedText: 'prevent incoming message rejection',
        explanation: 'Threatening silent loss of work email pressures staff to verify quickly.',
        howToVerify: 'Open account storage settings inside your real mail client to see true usage.',
      },
      {
        id: 'rf-acc-link',
        label: 'External mailbox verification portal',
        targetPart: 'link',
        highlightedText: 'webmail.mail-status-sync.training.example',
        explanation: 'Storage expansion never requires visiting an unfamiliar third-party domain.',
        howToVerify: 'Contact your IT service desk via your official ticketing portal.',
      },
    ],
    whyScrutinyMatters:
      'Mailbox quota scams target every role equally and often try to redirect people onto unfamiliar sign-in clones.',
    verificationSteps: [
      'Check actual storage usage directly inside your email client settings.',
      'Confirm the sender domain matches your organisation’s IT department.',
    ],
    saferAlternatives: [
      'Report the email to IT support using your internal helpdesk channel.',
      'Use a password manager so unfamiliar domains immediately stand out by failing to autofill.',
    ],
    reflectionQuestion: {
      prompt: 'How should you check whether your mailbox is truly at 99% capacity?',
      options: [
        'Follow the "Verify Mailbox Status" button immediately.',
        'Check the storage indicator inside your email client settings directly.',
        'Forward the email to a personal address to see if mail still works.',
      ],
      correctIndex: 1,
      explanation: 'Your email provider shows real storage usage natively inside settings without needing any external link.',
    },
  },
  {
    slug: 'unscheduled-hr-meeting-invite',
    title: 'Meeting Invitation — Policy Review Briefing',
    category: 'meeting',
    topicKey: 'sender_verification',
    difficulty: 'intermediate',
    senderDisplayName: 'People Ops Calendar',
    senderAddressPreview: 'calendar@meet-briefing-room.training.example',
    subjectLine: 'Updated Invitation: Mandatory 1:1 Role & Benefits Review (Tomorrow)',
    previewSnippet: 'Please open the attached agenda pack and confirm your attendance link.',
    bodyBlocks: [
      { type: 'greeting', text: 'Hi,' },
      {
        type: 'paragraph',
        text: 'An updated briefing regarding Q4 benefits adjustments has been added for your team tomorrow at 10:30. Please review the agenda and confirm attendance beforehand.',
      },
      {
        type: 'attachment_label',
        text: 'Attachment: Benefits_Agenda_2026.pdf.html (48 KB)',
        flagId: 'rf-mtg-att',
      },
      {
        type: 'cta',
        text: 'View Meeting & Agenda',
        flagId: 'rf-mtg-link',
        displayUrl: 'https://calendar.meet-briefing-room.training.example/rsvp',
      },
      { type: 'signature', text: 'People Operations Desk' },
    ],
    redFlags: [
      {
        id: 'rf-mtg-sender',
        label: 'Unfamiliar meeting domain',
        targetPart: 'sender',
        highlightedText: 'meet-briefing-room.training.example',
        explanation: 'Official HR calendar invites come from your company’s calendar platform and named organiser.',
        howToVerify: 'Open your real calendar app to see whether the meeting exists.',
      },
      {
        id: 'rf-mtg-att',
        label: 'Double file extension (.pdf.html)',
        targetPart: 'attachment',
        highlightedText: 'Benefits_Agenda_2026.pdf.html',
        explanation: 'A file ending in .html opens in a web browser, not a PDF reader—a common attachment disguise.',
        howToVerify: 'Never open unexpected .html attachments; verify the rightmost file extension.',
      },
      {
        id: 'rf-mtg-link',
        label: 'External RSVP link',
        targetPart: 'link',
        highlightedText: 'meet-briefing-room.training.example/rsvp',
        explanation: 'Curiosity about benefits or role changes is used to encourage quick clicks.',
        howToVerify: 'Message HR or your line manager via your normal workplace chat.',
      },
    ],
    whyScrutinyMatters:
      'HR and calendar topics ("benefits", "role review") naturally attract high curiosity and concern, making double-extension attachments especially risky.',
    verificationSteps: [
      'Check your official calendar directly rather than clicking RSVP links in email.',
      'Inspect the final file extension on any attachment label before opening.',
    ],
    saferAlternatives: [
      'Confirm the meeting exists directly with your manager or HR portal.',
      'Report unexpected .html attachments promptly.',
    ],
    reflectionQuestion: {
      prompt: 'What is suspicious about "Benefits_Agenda_2026.pdf.html"?',
      options: [
        'It uses underscores instead of spaces.',
        'It ends in .html, meaning it is a web page disguised to look like a PDF.',
        'It is 48 KB in size.',
      ],
      correctIndex: 1,
      explanation: 'The rightmost extension (.html) defines how the file opens. Double extensions like .pdf.html are a classic red flag.',
    },
  },
  {
    slug: 'supplier-invoice-bank-update',
    title: 'Payment Notification — Supplier Settlement Update',
    category: 'payment',
    topicKey: 'payment_fraud',
    difficulty: 'intermediate',
    senderDisplayName: 'Northbridge Logistics Accounts',
    senderAddressPreview: 'billing@northbridge-remit.training.example',
    subjectLine: 'Updated remittance notice — Invoice #NB-30492 (Due today)',
    previewSnippet: 'Please review our updated treasury settlement reference before releasing transfer.',
    bodyBlocks: [
      { type: 'greeting', text: 'Good afternoon Accounts,' },
      {
        type: 'paragraph',
        text: 'Due to a routine treasury audit this week, we have updated the remittance reference for Invoice #NB-30492 due today. Kindly confirm the revised settlement sheet below before cutoff.',
        flagId: 'rf-pay-change',
      },
      {
        type: 'cta',
        text: 'Review Revised Invoice Sheet',
        flagId: 'rf-pay-link',
        displayUrl: 'https://invoices.northbridge-remit.training.example/nb-30492',
      },
      {
        type: 'signature',
        text: 'Accounts Receivable · Direct Desk: +000 555 0199 (new temporary line)',
        flagId: 'rf-pay-phone',
      },
    ],
    redFlags: [
      {
        id: 'rf-pay-change',
        label: 'Last-minute payment detail change',
        targetPart: 'request',
        highlightedText: 'updated the remittance reference ... due today',
        explanation: 'Sudden bank or remittance updates timed right before payment cutoff are a hallmark of invoice fraud.',
        howToVerify: 'Follow dual-control vendor change verification procedures.',
      },
      {
        id: 'rf-pay-phone',
        label: '"New temporary" phone number in email signature',
        targetPart: 'sender',
        highlightedText: 'new temporary line',
        explanation: 'Supplying a new phone number in the same email tries to steer your verification call to the wrong party.',
        howToVerify: 'Always dial the previously verified phone number stored in your official vendor directory.',
      },
      {
        id: 'rf-pay-link',
        label: 'External invoice portal domain',
        targetPart: 'link',
        highlightedText: 'northbridge-remit.training.example',
        explanation: 'Compare the domain carefully against prior legitimate correspondence from the supplier.',
        howToVerify: 'Verify invoice numbers inside your internal accounting system.',
      },
    ],
    whyScrutinyMatters:
      'Invoice and bank-change fraud carries some of the highest financial impacts for organisations of every size, and process checks—not guesswork—stop it.',
    verificationSteps: [
      'Never rely on a phone number printed inside a bank-change email.',
      'Call your existing known supplier contact using your saved vendor directory.',
      'Require two-person approval before changing any payee settlement detail.',
    ],
    saferAlternatives: [
      'Hold the transfer until out-of-band confirmation is logged.',
      'Report suspicious vendor billing notices to Finance leadership and IT security.',
    ],
    reflectionQuestion: {
      prompt: 'Before honouring a supplier’s bank-detail update sent by email, how should you verify it?',
      options: [
        'Call the "new temporary line" printed at the bottom of the email.',
        'Call the verified contact number already stored in your trusted vendor directory.',
        'Reply "Please confirm this is genuine" to the same email.',
      ],
      correctIndex: 1,
      explanation: 'Out-of-band confirmation using a previously trusted directory number ensures you speak with the genuine supplier.',
    },
  },
  {
    slug: 'unusual-signin-security-alert',
    title: 'Security Alert — Unrecognised Device Push Notice',
    category: 'security_alert',
    topicKey: 'mfa_fatigue',
    difficulty: 'applied',
    senderDisplayName: 'Identity Guard Alerts',
    senderAddressPreview: 'alerts@sso-device-check.training.example',
    subjectLine: 'Unusual sign-in review requested — New browser session detected',
    previewSnippet: 'A sign-in approval check was requested from an unrecognised device. Review location details.',
    bodyBlocks: [
      { type: 'greeting', text: 'Security Notice,' },
      {
        type: 'paragraph',
        text: 'An unrecognised browser session attempted to access your workspace account 4 minutes ago. If this was not you, review the session notice immediately to block further MFA alerts.',
        flagId: 'rf-sec-urg',
      },
      {
        type: 'cta',
        text: 'Review & Cancel Session',
        flagId: 'rf-sec-link',
        displayUrl: 'https://sso-alert.sso-device-check.training.example/cancel',
      },
      { type: 'signature', text: 'Identity Monitoring Service' },
    ],
    redFlags: [
      {
        id: 'rf-sec-sender',
        label: 'Unrecognised security alert domain',
        targetPart: 'sender',
        highlightedText: 'sso-device-check.training.example',
        explanation: 'Real single sign-on alerts come from your organisation’s verified identity provider domain.',
        howToVerify: 'Open your real account security page from your saved bookmark.',
      },
      {
        id: 'rf-sec-urg',
        label: 'Fear-based "cancel session" button',
        targetPart: 'urgency',
        highlightedText: '4 minutes ago ... immediately',
        explanation: 'Mimicking a helpful security warning exploits your desire to protect your account quickly.',
        howToVerify: 'Check recent sign-in activity natively inside your official account portal.',
      },
      {
        id: 'rf-sec-link',
        label: 'Off-domain review link',
        targetPart: 'link',
        highlightedText: 'sso-device-check.training.example/cancel',
        explanation: 'Clicking directly to "cancel" a fake alert can lead to deceptive confirmation pages.',
        howToVerify: 'Deny unexpected MFA prompts inside your authenticator app and contact IT directly.',
      },
    ],
    whyScrutinyMatters:
      'Security alerts ironically trick security-conscious people because acting fast feels like the responsible move. The right move is acting fast through the *official* app—not the emailed button.',
    verificationSteps: [
      'Navigate directly to your identity provider’s security dashboard via a bookmark.',
      'Deny any authenticator push prompt you did not initiate yourself.',
    ],
    saferAlternatives: [
      'Report suspicious security alerts to IT security so they can verify true logs.',
      'Update your password directly via official settings if real unsolicited MFA prompts occurred.',
    ],
    reflectionQuestion: {
      prompt: 'An email warns of a suspicious login 4 minutes ago with a "Review & Cancel Session" button. What should you do?',
      options: [
        'Open your official account security page directly via bookmark to check recent activity.',
        'Click the button inside the email as quickly as possible.',
        'Ignore the alert completely even if you also received unexpected MFA prompts.',
      ],
      correctIndex: 0,
      explanation: 'Checking sign-in logs natively through your trusted bookmark verifies reality safely without relying on emailed links.',
    },
  },
  {
    slug: 'executive-quick-favour-comms',
    title: 'Workplace Impersonation — Quick Off-Process Request',
    category: 'internal_comms',
    topicKey: 'impersonation',
    difficulty: 'applied',
    senderDisplayName: 'Managing Director (Mobile)',
    senderAddressPreview: 'md.office.desk@exec-mail-external.training.example',
    subjectLine: 'Quick check before I head into client review',
    previewSnippet: 'Are you free for two minutes? Need a quick staff roster confirmation sent urgently.',
    bodyBlocks: [
      { type: 'greeting', text: 'Hi,' },
      {
        type: 'paragraph',
        text: 'I am stepping into a board review and cannot take calls right now. Could you open the draft partner summary below and handle this discreetly before lunch?',
        flagId: 'rf-int-sec',
      },
      {
        type: 'cta',
        text: 'Open Executive Note',
        flagId: 'rf-int-link',
        displayUrl: 'https://notes.exec-mail-external.training.example/brief',
      },
      { type: 'signature', text: 'Sent from mobile' },
    ],
    redFlags: [
      {
        id: 'rf-int-sender',
        label: 'External address imitating leadership',
        targetPart: 'sender',
        highlightedText: 'exec-mail-external.training.example',
        explanation: 'The display name says "Managing Director (Mobile)" while the actual email comes from outside the company.',
        howToVerify: 'Always verify the full email address behind executive display names.',
      },
      {
        id: 'rf-int-sec',
        label: 'Isolation + "cannot take calls" excuse',
        targetPart: 'urgency',
        highlightedText: 'cannot take calls right now ... handle this discreetly',
        explanation: 'Telling you not to call or check with colleagues specifically blocks normal verification.',
        howToVerify: 'Confirm via internal chat, an executive assistant, or your established team lead.',
      },
      {
        id: 'rf-int-link',
        label: 'Unapproved external note link',
        targetPart: 'link',
        highlightedText: 'exec-mail-external.training.example/brief',
        explanation: 'Internal leadership briefs belong inside authorised company tools, not external links.',
        howToVerify: 'Report impersonation attempts right away.',
      },
    ],
    whyScrutinyMatters:
      'Workplace hierarchy makes people reluctant to question senior titles. Good security culture explicitly empowers every team member to verify unusual requests—even from executives.',
    verificationSteps: [
      'Check the actual sending address after the @ sign.',
      'Reach out through your official internal chat tool or line manager before acting.',
    ],
    saferAlternatives: [
      'Flag the email via the Report Suspicious control so colleagues are alerted.',
      'Remember that genuine leaders appreciate verification on unusual or sensitive requests.',
    ],
    reflectionQuestion: {
      prompt: 'Why do executive impersonation emails often say "I cannot take calls right now — please handle discreetly"?',
      options: [
        'To discourage you from verifying the request with the real person or colleagues.',
        'Because mobile phones automatically add that phrase.',
        'To comply with data privacy rules.',
      ],
      correctIndex: 0,
      explanation: 'Isolation and "don’t call" cues are designed to defeat second-channel verification.',
    },
  },
];

export const SEED_ASSESSMENTS = [
  {
    slug: 'final-competency-30',
    programmeSlug: 'foundation-30-day',
    title: '30-Day Foundation Competency Assessment',
    description:
      'Scenario-based assessment covering sender identity, URL inspection, artificial urgency, risky attachments, and reporting habits.',
    type: 'final_competency',
    passScorePct: 80,
    estimatedMinutes: 8,
    questionsJson: [
      {
        id: 'fc30-1',
        topicKey: 'sender_verification',
        prompt: 'An email displays "IT Service Desk" in your mobile inbox. What is the most reliable way to check who actually sent it?',
        options: [
          'Check whether the greeting sounds polite.',
          'Expand the sender details to inspect the domain after the @ symbol.',
          'Check if the signature includes a company address.',
        ],
        correctIndex: 1,
        explanation: 'Display names and email signatures are easy to copy; inspect the domain after the @ symbol.',
      },
      {
        id: 'fc30-2',
        topicKey: 'suspicious_urls',
        prompt: 'Which registered domain hosts "https://portal.yourorg.com.account-check.example/auth"?',
        options: ['yourorg.com', 'portal.yourorg.com', 'account-check.example'],
        correctIndex: 2,
        explanation: 'Reading left from the first single slash after https:// reveals the true root domain: account-check.example.',
      },
      {
        id: 'fc30-3',
        topicKey: 'unexpected_urgency',
        prompt: 'A courier message warns your parcel will be destroyed with a penalty unless you verify within 2 hours. What is the best action?',
        options: [
          'Click immediately to avoid the fee.',
          'Verify independently on the merchant or official courier site using your order record.',
          'Reply with your home address and phone number.',
        ],
        correctIndex: 1,
        explanation: 'Artificial countdowns and penalty fees are pressure cues—always verify through an independent bookmark or app.',
      },
      {
        id: 'fc30-4',
        topicKey: 'attachments',
        prompt: 'An unexpected supplier email includes "Statement_July.pdf.html". What should you do?',
        options: [
          'Open it because it mentions PDF.',
          'Do not open it; recognise the .html extension as suspicious and report it.',
          'Forward it to everyone in your team to ask if it belongs to them.',
        ],
        correctIndex: 1,
        explanation: 'The final extension is .html (a browser page), often used to mimic sign-in screens offline.',
      },
      {
        id: 'fc30-5',
        topicKey: 'reporting_habits',
        prompt: 'You accidentally clicked a link inside an authorised awareness exercise or a real suspicious email. What helps your organisation most?',
        options: [
          'Close the tab quietly and tell nobody.',
          'Report it promptly so security can review, support you, and protect teammates.',
          'Delete the email from both Inbox and Trash.',
        ],
        correctIndex: 1,
        explanation: 'Fast, blame-free reporting dramatically shortens response time and protects colleagues.',
      },
      {
        id: 'fc30-6',
        topicKey: 'safe_verification',
        prompt: 'What does an HTTPS padlock icon in the browser bar actually confirm?',
        options: [
          'That the website is verified as your real employer.',
          'That traffic between your browser and that server is encrypted in transit.',
          'That the website has passed a phishing audit.',
        ],
        correctIndex: 1,
        explanation: 'HTTPS protects transit privacy, not domain authenticity. Always verify the domain name itself.',
      },
    ] as QuizQuestion[],
  },
  {
    slug: 'final-competency-60',
    programmeSlug: 'workplace-60-day',
    title: '60-Day Workplace Defence Assessment',
    description:
      'Comprehensive evaluation adding executive impersonation, credential hygiene, and supplier payment fraud verification.',
    type: 'final_competency',
    passScorePct: 80,
    estimatedMinutes: 10,
    questionsJson: [
      {
        id: 'fc60-1',
        topicKey: 'impersonation',
        prompt: 'An external email using your director’s name asks for an urgent staff roster and says "I cannot take calls — keep this discreet". How should you respond?',
        options: [
          'Send the roster quickly to assist leadership.',
          'Verify via an official internal channel or line manager before taking any action.',
          'Reply to the email asking for their employee ID.',
        ],
        correctIndex: 1,
        explanation: 'Use a separate, verified internal channel whenever someone requests sensitive records or secrecy.',
      },
      {
        id: 'fc60-2',
        topicKey: 'payment_fraud',
        prompt: 'A supplier emails new bank-account details on invoice due day with a "new temporary desk phone number". How do you verify?',
        options: [
          'Call the temporary number printed in the new email.',
          'Call the verified phone number previously saved in your vendor master record.',
          'Proceed if the invoice amount matches what you expected.',
        ],
        correctIndex: 1,
        explanation: 'Invoice amounts can be visible in compromised threads—always call back on a pre-verified directory number.',
      },
      {
        id: 'fc60-3',
        topicKey: 'credential_requests',
        prompt: 'Why is a password manager refusing to autofill a helpful security signal?',
        options: [
          'It suggests the current web address may not match the real domain you saved.',
          'It means your password has expired.',
          'It indicates your internet speed is slow.',
        ],
        correctIndex: 0,
        explanation: 'Password managers match exact domains and ignore lookalike sites that fool human eyes.',
      },
      {
        id: 'fc60-4',
        topicKey: 'mfa_fatigue',
        prompt: 'Repeated unsolicited MFA approval requests appear on your phone at 21:00. What is the right sequence?',
        options: [
          'Approve once to stop the notifications.',
          'Deny the prompts, notify IT security, and change your password.',
          'Turn off MFA until morning.',
        ],
        correctIndex: 1,
        explanation: 'Unsolicited prompts mean someone likely attempted to sign in with your password—deny, report, and rotate credentials.',
      },
      {
        id: 'fc60-5',
        topicKey: 'suspicious_urls',
        prompt: 'Which practice avoids almost all emailed login link traps?',
        options: [
          'Only clicking links coloured blue.',
          'Opening critical work apps from saved bookmarks instead of email buttons.',
          'Checking whether the email includes a company logo.',
        ],
        correctIndex: 1,
        explanation: 'Using trusted bookmarks takes you to the real domain regardless of how convincing an email looks.',
      },
    ] as QuizQuestion[],
  },
  {
    slug: 'final-competency-90',
    programmeSlug: 'champion-90-day',
    title: '90-Day Security Habit Mastery Exam',
    description:
      'Full 10-topic competency assessment evaluating applied judgement across everyday phishing and impersonation scenarios.',
    type: 'final_competency',
    passScorePct: 85,
    estimatedMinutes: 12,
    questionsJson: [
      {
        id: 'fc90-1',
        topicKey: 'sender_verification',
        prompt: 'An email passes visual inspection, but Reply-To points to an unrelated free webmail account. What should you do?',
        options: [
          'Reply normally since the From display name looks right.',
          'Pause and confirm through an independent trusted channel before responding.',
          'Assume it is a forwarding rule set by IT.',
        ],
        correctIndex: 1,
        explanation: 'Unexpected external Reply-To addresses are a common technique for intercepting replies.',
      },
      {
        id: 'fc90-2',
        topicKey: 'suspicious_urls',
        prompt: 'Why should you inspect links on mobile by pressing and holding (or checking previews) instead of tapping quickly?',
        options: [
          'Mobile screens hide underlying URLs behind buttons and truncate long lookalike domains.',
          'Pressing and holding scans the destination server for malware.',
          'It resets the link expiry timer.',
        ],
        correctIndex: 0,
        explanation: 'Compact mobile layouts make it harder to see full sender headers and destination root domains.',
      },
      {
        id: 'fc90-3',
        topicKey: 'attachments',
        prompt: 'A spreadsheet arrives from a prospective vendor asking you to "Click Enable Macros to view pricing table". What is the safest response?',
        options: [
          'Enable macros temporarily to read the prices.',
          'Keep macros disabled, decline to run it, and request a standard static document via verified contact.',
          'Save the file with a new name and enable macros.',
        ],
        correctIndex: 1,
        explanation: 'Routine pricing sheets never require active macros; enabling them can execute unauthorised code.',
      },
      {
        id: 'fc90-4',
        topicKey: 'payment_fraud',
        prompt: 'Which combination of controls provides the strongest protection against supplier bank-change fraud?',
        options: [
          'Checking for spelling errors alone.',
          'Out-of-band callback using a saved vendor record plus dual-person finance approval.',
          'Asking the sender to attach the company logo again.',
        ],
        correctIndex: 1,
        explanation: 'Process controls (saved callback + dual approval) stop even polished, error-free compromised email threads.',
      },
      {
        id: 'fc90-5',
        topicKey: 'mfa_fatigue',
        prompt: 'Someone messages on chat claiming to be IT and asks for the 6-digit verification code just texted to you to "clear a sync error". What should you do?',
        options: [
          'Read back the code so the ticket closes quickly.',
          'Never share one-time codes; refuse and report the interaction to your real IT service desk.',
          'Share only the first three digits.',
        ],
        correctIndex: 1,
        explanation: 'One-time verification codes exist solely for your own sign-in—legitimate IT never asks you to read them back.',
      },
      {
        id: 'fc90-6',
        topicKey: 'reporting_habits',
        prompt: 'What does a healthy, non-punitive phishing awareness culture treat a simulation click as?',
        options: [
          'A permanent mark of employee failure.',
          'A constructive learning moment paired with immediate context and spaced refresher training.',
          'Proof that automated security tools are unnecessary.',
        ],
        correctIndex: 1,
        explanation: 'Research shows blame suppresses real-world reporting, whereas supportive immediate education builds lasting vigilance.',
      },
      {
        id: 'fc90-7',
        topicKey: 'safe_verification',
        prompt: 'Does passing a phishing awareness certificate make someone "phishing-proof"?',
        options: [
          'Yes, once certified no further caution is required.',
          'No—awareness lowers risk and strengthens habits, alongside continuous refreshers and technical safeguards.',
          'Yes, for five full years.',
        ],
        correctIndex: 1,
        explanation: 'No individual is ever 100% phishing-proof; layered technical controls and ongoing refreshers remain essential.',
      },
    ] as QuizQuestion[],
  },
];
