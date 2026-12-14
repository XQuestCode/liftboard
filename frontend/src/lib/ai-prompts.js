// xquest: ready-made messages for the assistants (views/Assistants.jsx). Plain English on purpose:
// they are pasted into Claude, ChatGPT or Gemini, which answer in the person's own language anyway.
// An assistant cannot add a connector to itself from a chat (the apps require the person to do it
// in their settings), so the first message asks it to guide them through those settings instead.

/** Asks the assistant to walk a non-technical person through adding Liftboard as a connector. */
export const helpPrompt = (name, address) =>
  `I'm not technical. Please walk me through adding a custom connector in ${name}, one small step at a time, and wait for me to say "done" after each step. ` +
  `The connector is called Liftboard and its address is ${address} . ` +
  `If there are fields for OAuth or a client ID, I should leave them empty. ` +
  `When a Liftboard page opens and asks me to sign in, I sign in and press Allow. Start with step 1.`

/** The first message once connected: look around, ask about goals, then log what they report. */
export const startPrompt = () =>
  `You're now connected to my Liftboard, the app where I track my workouts, food, water and supplements. ` +
  `First, look at my Liftboard profile, plan and recent activity. Then ask me 3 short questions about my goals (one at a time). ` +
  `From then on, whenever I tell you what I ate, drank or lifted, or my body weight, log it in Liftboard for me, work out the calories and protein yourself, ` +
  `and tell me in one line what you logged. Keep your answers short and simple.`
