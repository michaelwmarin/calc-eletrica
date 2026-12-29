export interface Feedback {
  text: string;
  error?: boolean;
}

export function failure(error: unknown): Feedback {
  return { text: error instanceof Error ? error.message : "Não foi possível concluir.", error: true };
}

export function FeedbackLine({ feedback }: { feedback: Feedback | null }) {
  return (
    <p role="status" className={"mr-auto text-xs " + (feedback?.error ? "text-danger" : "text-ink-2")}>
      {feedback?.text}
    </p>
  );
}
