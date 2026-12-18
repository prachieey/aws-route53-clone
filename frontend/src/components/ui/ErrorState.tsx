"use client";

import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  retryLabel = "Try again",
  className = "",
}: ErrorStateProps) {
  return (
    <div role="alert" className={className}>
      <Alert
        type="error"
        header={title}
        action={
          onRetry ? <Button onClick={onRetry}>{retryLabel}</Button> : undefined
        }
      >
        {message}
      </Alert>
    </div>
  );
}
