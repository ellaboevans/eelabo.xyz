"use client";

import ExternalLink from "@/components/external-link";
import { generateExplanation } from "@/lib/utils/reg-explanations";
import React, { useState, useEffect, useRef } from "react";

type MatchGroup = {
  start: number;
  end: number;
  text: string;
  isMatch: boolean;
};

const DEBOUNCE_DELAY = 500;

export default function Regfatto() {
  const [displayedInputText, setDisplayedInputText] = useState(
    "I tried some things that made you wanna stay"
  );
  const [displayedRegexPattern, setDisplayedRegexPattern] = useState("\\b\\w{4}\\b");
  const [displayedRegexFlags, setDisplayedRegexFlags] = useState("g");

  // Using debounced state to prevent unnecessary re-renders to prevent the
  // page regex from freezing. Not debouncing the flags cos flags don't usually need debouncing.
  const [debouncedInputText, setDebouncedInputText] = useState(displayedInputText);
  const [debouncedRegexPattern, setDebouncedRegexPattern] = useState(displayedRegexPattern);
  const [regexFlags, setRegexFlags] = useState(displayedRegexFlags);

  const [matches, setMatches] = useState<MatchGroup[]>([]);
  const [isValidRegex, setIsValidRegex] = useState(true);
  const [explanation, setExplanation] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedRegexPattern(displayedRegexPattern);
    }, DEBOUNCE_DELAY);

    return () => {
      clearTimeout(handler);
    };
  }, [displayedRegexPattern]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedInputText(displayedInputText);
    }, DEBOUNCE_DELAY);

    return () => {
      clearTimeout(handler);
    };
  }, [displayedInputText]);

  useEffect(() => {
    const currentInputText = debouncedInputText;
    const currentRegexPattern = debouncedRegexPattern;

    if (!currentRegexPattern) {
      setIsValidRegex(true);
      setMatches([
        {
          start: 0,
          end: currentInputText.length,
          text: currentInputText,
          isMatch: false,
        },
      ]);
      setExplanation("Enter a regular expression.");
      return;
    }

    try {
      const regex = new RegExp(currentRegexPattern, regexFlags);
      setIsValidRegex(true);
      const newMatches: MatchGroup[] = [];
      let match;
      let lastMatchEnd = 0;

      // For global flag, find all matches and non-matches
      if (regexFlags.includes("g")) {
        regex.lastIndex = 0;

        while ((match = regex.exec(currentInputText)) !== null) {
          if (match.index > lastMatchEnd) {
            newMatches.push({
              start: lastMatchEnd,
              end: match.index,
              text: currentInputText.slice(lastMatchEnd, match.index),
              isMatch: false,
            });
          }

          newMatches.push({
            start: match.index,
            end: match.index + match[0].length,
            text: match[0],
            isMatch: true,
          });

          lastMatchEnd = regex.lastIndex;

          // Handle zero-length matches to avoid infinite loops
          if (match[0].length === 0) {
            regex.lastIndex++;
          }
        }

        if (lastMatchEnd < currentInputText.length) {
          newMatches.push({
            start: lastMatchEnd,
            end: currentInputText.length,
            text: currentInputText.slice(lastMatchEnd),
            isMatch: false,
          });
        }

        if (newMatches.length === 0 && currentInputText.length > 0) {
          newMatches.push({
            start: 0,
            end: currentInputText.length,
            text: currentInputText,
            isMatch: false,
          });
        }
      } else {
        // For non-global, just find the first match
        const match = regex.exec(currentInputText);
        if (match) {
          // Add text before match
          if (match.index > 0) {
            newMatches.push({
              start: 0,
              end: match.index,
              text: currentInputText.slice(0, match.index),
              isMatch: false,
            });
          }
          // Add the match
          newMatches.push({
            start: match.index,
            end: match.index + match[0].length,
            text: match[0],
            isMatch: true,
          });
          // Add text after match
          const endOfMatch = match.index + match[0].length;
          if (endOfMatch < currentInputText.length) {
            newMatches.push({
              start: endOfMatch,
              end: currentInputText.length,
              text: currentInputText.slice(endOfMatch),
              isMatch: false,
            });
          }
        } else {
          newMatches.push({
            start: 0,
            end: currentInputText.length,
            text: currentInputText,
            isMatch: false,
          });
        }
      }

      setMatches(newMatches);
      const explanationText = generateExplanation(regex, regexFlags);
      setExplanation(explanationText);
    } catch (e) {
      setIsValidRegex(false);
      setMatches([
        {
          start: 0,
          end: currentInputText.length,
          text: currentInputText,
          isMatch: false,
        },
      ]);
      setExplanation(
        `Invalid regular expression: ${e instanceof Error ? e.message : "Unknown error"}`
      );
    }
  }, [debouncedInputText, debouncedRegexPattern, regexFlags]);

  const setCursorPosition = (position: number) => {
    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(position, position);
    }
  };

  const handleFlagsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newFlags = e.target.value;
    setDisplayedRegexFlags(newFlags);
    setRegexFlags(newFlags);
  };

  return (
    <div className="mt-10">
      <div className="">
        <div>
          <section className="flex flex-col sm:flex-row gap-2.5 mb-2.5">
            <div className="w-full">
              <h6 className="mb-2">Regular Expression (without //)</h6>
              <input
                type="text"
                value={displayedRegexPattern}
                onChange={(e) => setDisplayedRegexPattern(e.target.value)}
                placeholder="Enter regex pattern without the slashes"
                aria-label="Regular expression"
                className={` w-full p-2 font-mono border ${
                  isValidRegex ? "border-(--field-line)" : "border-(--error)"
                } rounded text-(--foreground) focus:border-(--foreground) focus:outline-none bg-(--surface)`}
              />
              <small className="text-(--muted) text-xs block mt-1">
                Avoid patterns that cause{" "}
                <ExternalLink href="https://www.regular-expressions.info/catastrophic.html">
                  Catastrophic Backtracking
                </ExternalLink>{" "}
                to prevent freezing.
              </small>
            </div>
            <div className="w-full sm:w-32 mt-4 sm:mt-0">
              <h6 className="mb-2">Flags</h6>
              <input
                type="text"
                value={displayedRegexFlags}
                onChange={handleFlagsChange}
                placeholder="e.g. gi"
                aria-label="Flags"
                className=" w-full p-2 font-mono border text-(--foreground) focus:border-(--foreground) border-(--field-line) rounded focus:outline-none bg-(--surface) "
              />
            </div>
          </section>

          <h6 className="mb-2 mt-6">Test string</h6>
          <textarea
            ref={textareaRef}
            rows={6}
            value={displayedInputText}
            placeholder="Insert your test string here"
            aria-label="Test string"
            onChange={(e) => setDisplayedInputText(e.target.value)}
            className="w-full p-2.5 font-mono text-(--foreground) focus:border-(--foreground) text-base resize-none leading-relaxed border border-(--field-line) rounded focus:outline-none bg-(--surface) "
          />
          <div className=" text-(--body)">
            {matches.filter((m) => m.isMatch).length > 0 ? (
              <>
                <p className="">Matches ({matches.filter((m) => m.isMatch).length}) :</p>
                <ul className="list-none p-0 flex flex-wrap gap-2 items-center">
                  {matches
                    .filter((m) => m.isMatch)
                    .map((match, i) => (
                      <li key={i} className="">
                        <button
                          onClick={() => setCursorPosition(match.start)}
                          className="underline decoration-(--link-line) hover:decoration-current transition-colors duration-300"
                        >
                          {match.text}
                        </button>
                      </li>
                    ))}
                </ul>
              </>
            ) : (
              <p className="text-(--muted)">No matches found</p>
            )}
          </div>
        </div>
        <div className="mt-6 ">
          <h2 className="text-xl font-semibold mb-2">Explanation</h2>
          <div className="font-mono bg-transparent text-sm text-(--body) whitespace-pre-wrap">
            {explanation}
          </div>
        </div>
      </div>
    </div>
  );
}
