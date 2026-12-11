import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { toast } from 'sonner';
import type { Plan } from './Journey';
import type { Intent } from './data';
import { requestApi } from './requestApi';

export type Message = { role: 'assistant' | 'student'; text: string };

export type Relationship = {
  source_intent: string;
  target_intent: string;
  note: string;
};

export type Assignment = {
  departmentId: string;
  summary: string;
  status: string;
  responseDueAt?: string;
  recoveryState?: string;
  recoveryFrom?: string;
  updatedAt?: string;
  appointment?: { scheduledAt: string; isSimulated: boolean };
  events?: { label: string; at: string; simulated?: boolean; note?: string }[];
};

export type Request = {
  id: string;
  createdAt: string;
  journey?: Plan;
  assignments: Assignment[];
};

type State = {
  messages: Message[];
  plan: Plan | null;
  feeDeadline: number | null;
  relationships: Relationship[];
  setPlan: (value: Plan | null) => void;
  setFeeDeadline: (value: number | null) => void;
  setRelationships: (value: Relationship[]) => void;
  concerns: Intent[];
  preference: string;
  selected: string[];
  requests: Request[];
  loadRequests: () => Promise<void>;
  setPreference: (x: string) => void;
  addMessage: (m: Message) => void;
  setConcerns: (x: Intent[]) => void;
  toggleConcern: (x: Intent) => void;
  setSelected: (x: string[]) => void;
  addRequest: (x: Request) => void;
  reset: () => void;
};

const initial: Message[] = [
  {
    role: 'assistant',
    text: "Hi! I'm your CareBridge support navigator. You can tell me what's been troubling you in your own words, and I'll help connect you to the right university support.",
  },
];

export const useApp = create<State>()(
  persist(
    (set) => ({
      messages: initial,
      plan: null,
      feeDeadline: null,
      relationships: [],
      setPlan: (plan) => set({ plan }),
      setFeeDeadline: (feeDeadline) => set({ feeDeadline }),
      setRelationships: (relationships) => set({ relationships }),
      concerns: [],
      preference: 'No preference',
      selected: [],
      requests: [],
      loadRequests: async () => {
        try {
          set({ requests: await requestApi<Request[]>('/requests') });
        } catch (error) {
          toast.error((error as Error).message);
        }
      },
      setPreference: (preference) => set({ preference }),
      addMessage: (m) => set((s) => ({ messages: [...s.messages, m] })),
      setConcerns: (concerns) => set({ concerns }),
      toggleConcern: (x) =>
        set((s) => ({
          concerns: s.concerns.includes(x) ? s.concerns.filter((c) => c !== x) : [...s.concerns, x],
        })),
      setSelected: (selected) => set({ selected }),
      addRequest: (x) => set((s) => ({ requests: [x, ...s.requests.filter((r) => r.id !== x.id)] })),
      reset: () =>
        set({
          messages: initial,
          plan: null,
          feeDeadline: null,
          relationships: [],
          concerns: [],
          selected: [],
          preference: 'No preference',
        }),
    }),
    {
      name: 'carebridge-mongodb',
      partialize: ({ preference }) => ({ preference }),
    },
  ),
);
