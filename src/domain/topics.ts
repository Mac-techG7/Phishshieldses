export interface PhishingTopic {
  key: string;
  label: string;
  shortLabel: string;
  description: string;
}

export const PHISHING_TOPICS: PhishingTopic[] = [
  {
    key: 'sender_verification',
    label: 'Sender Verification',
    shortLabel: 'Senders',
    description: 'Inspecting display names, reply-to headers, and lookalike domains before acting.',
  },
  {
    key: 'suspicious_urls',
    label: 'Suspicious URLs',
    shortLabel: 'URLs',
    description: 'Reading root domains, spotting misleading subdomains, and checking link destinations safely.',
  },
  {
    key: 'unexpected_urgency',
    label: 'Unexpected Urgency',
    shortLabel: 'Urgency',
    description: 'Recognising artificial deadlines, threats of suspension, and emotional pressure cues.',
  },
  {
    key: 'attachments',
    label: 'Attachments & Macros',
    shortLabel: 'Attachments',
    description: 'Handling unexpected invoices, archives, HTML files, and macro-enabled documents safely.',
  },
  {
    key: 'impersonation',
    label: 'Executive & Brand Impersonation',
    shortLabel: 'Impersonation',
    description: 'Spotting subtle colleague, vendor, or leadership spoofing in everyday communications.',
  },
  {
    key: 'credential_requests',
    label: 'Credential Requests',
    shortLabel: 'Credentials',
    description: 'Protecting passwords, session links, and single sign-on tokens from deceptive prompts.',
  },
  {
    key: 'payment_fraud',
    label: 'Payment & Invoice Fraud',
    shortLabel: 'Payments',
    description: 'Verifying bank-detail updates, wire requests, and urgent supplier invoice changes out-of-band.',
  },
  {
    key: 'mfa_fatigue',
    label: 'MFA Fatigue & Prompt Bombing',
    shortLabel: 'MFA Fatigue',
    description: 'Responding safely to unexpected push approvals and one-time verification code requests.',
  },
  {
    key: 'reporting_habits',
    label: 'Reporting Suspicious Messages',
    shortLabel: 'Reporting',
    description: 'Escalating questionable emails quickly so teams can protect colleagues early.',
  },
  {
    key: 'safe_verification',
    label: 'Safe Verification Habits',
    shortLabel: 'Verification',
    description: 'Using trusted bookmarks, known phone numbers, and second-channel checks as daily reflexes.',
  },
];

export const TOPIC_LABELS: Record<string, string> = Object.fromEntries(
  PHISHING_TOPICS.map((t) => [t.key, t.label])
);

export const SIMULATION_CATEGORIES: Record<string, string> = {
  doc_share: 'Document Sharing',
  delivery: 'Delivery Update',
  account_verify: 'Account Verification',
  meeting: 'Meeting Invitation',
  payment: 'Payment Notification',
  security_alert: 'Security Alert',
  internal_comms: 'Workplace Communication',
};
