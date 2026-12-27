"use client";

import { Provider } from "@lyket/react";
import { ReactNode } from "react";

type LyketProviderProps = {
  children: ReactNode;
};

export default function LyketProvider({ children }: Readonly<LyketProviderProps>) {
  const apiKey = process.env.NEXT_PUBLIC_LYKET_API_KEY;

  if (!apiKey) {
    return <>{children}</>;
  }

  return (
    <Provider
      apiKey={apiKey}
      theme={{
        colors: {
          primary: "var(--foreground)",
          text: "var(--muted)",
          highlight: "var(--surface-hover)",
          icon: "var(--foreground)",
          background: "transparent",
        },
      }}
    >
      {children}
    </Provider>
  );
}
