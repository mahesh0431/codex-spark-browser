import React, { useState } from 'react';

interface NewTabProps {
  onCreatePage: (prompt: string) => void;
}

const LUCKY_PROMPTS = [
  "A color palette generator with contrast ratios and accessibility scores",
  "A flight departure board for a retro-futuristic airport terminal",
  "A cocktail recipe builder where you pick ingredients and it suggests drinks",
  "A volcano monitoring dashboard with seismic activity and alert levels",
  "A deep sea creature field guide with depth zones and habitat maps",
  "A transit route planner showing connections, fares, and travel times",
  "A space mission log with crew profiles, experiments, and status updates",
  "A vintage vinyl record collection catalog sorted by genre and decade",
  "A hiking trail directory with elevation profiles and difficulty ratings",
  "A ferry timetable for an island archipelago with route maps",
];

export const NewTab: React.FC<NewTabProps> = ({ onCreatePage }) => {
  const [prompt, setPrompt] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim()) {
      onCreatePage(prompt.trim());
    }
  };

  const handleHowItWorks = () => {
    onCreatePage(
      `Create a polished product page for "Codex Live Browser", a generative browser powered by Codex App Server. ` +
      `Present it as a new kind of browser: instead of retrieving a prebuilt website, the user describes what they want to explore and Codex creates a complete interactive page live. ` +
      `Show how users genuinely browse through generated tabs, links, forms, actions, back and forward navigation, and evolving pages. ` +
      `Mention Codex App Server as the local generative engine, but keep the focus on the browser experience rather than teaching the underlying protocol. ` +
      `Clarify that this is generative browsing rather than verified live web retrieval unless search or data tools are added. ` +
      `Mention that every page, including this documentation page, is generated from scratch. ` +
      `State that this is an experiment, Codex can make mistakes, and results vary. Do not make "world's first" or "groundbreaking" claims. ` +
      `Add a "See Examples" call to action that navigates to examples of GenUI experiences Codex can generate.`
    );
  };

  const handleLucky = () => {
    if (prompt.trim().length >= 3) {
      onCreatePage(prompt.trim());
    } else {
      const randomPrompt = LUCKY_PROMPTS[Math.floor(Math.random() * LUCKY_PROMPTS.length)];
      onCreatePage(randomPrompt);
    }
  };

  return (
    <div className="newtab-page">
      <div className="newtab-content">
        {/* Branding — visible only on mobile (CSS-controlled) */}
        <div className="newtab-branding">
          <h1 className="newtab-brand-title">Codex Live Browser</h1>
          <p className="newtab-brand-subtitle">Browse anything. Codex generates the interface live.</p>
        </div>

        <form onSubmit={handleSubmit} className="newtab-form">
          <div className="newtab-input-row">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="newtab-input"
              placeholder="Describe any interface or topic..."
              aria-label="Describe a GenUI experience to generate"
              autoFocus
            />
            <button type="submit" className="newtab-submit" aria-label="Submit">
              <span className="material-symbols-outlined">keyboard_return</span>
            </button>
          </div>
        </form>

        <div className="newtab-buttons">
          <button onClick={handleHowItWorks} className="newtab-btn newtab-how-it-works">
            How does this work?
          </button>
          <button onClick={handleLucky} className="newtab-btn newtab-lucky">
            I'm Feeling Lucky
          </button>
        </div>
      </div>
    </div>
  );
};
