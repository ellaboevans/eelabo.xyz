import React from "react";

// A short CSS fade on each page. It runs without JavaScript, so content is
// never stuck invisible, and it's turned off for Reduce Motion (globals.css).
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
