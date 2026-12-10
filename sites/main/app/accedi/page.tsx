"use client";

import { FirebaseError } from "firebase/app";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useUser } from "@/components/UserProvider";

const MESSAGES: Record<string, string> = {
  "auth/invalid-email": "Email non valida.",
  "auth/user-not-found": "Utente non trovato.",
  "auth/wrong-password": "Password errata.",
  "auth/invalid-credential": "Email o password errate.",
  "auth/email-already-in-use": "Email già registrata.",
  "auth/weak-password": "La password deve avere almeno 6 caratteri.",
  "auth/too-many-requests": "Troppi tentativi. Riprova tra qualche minuto.",
};

export default function AccediPage() {
  const { configured, login, register, user } = useUser();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reg = mode === "register";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const username = String(f.get("username") ?? "").trim();
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    if (reg && username.length < 3) return setError("Il nome utente deve avere almeno 3 caratteri.");
    if (password.length < 6) return setError("La password deve avere almeno 6 caratteri.");
    setBusy(true);
    setError("");
    try {
      if (reg) await register(username, email, password);
      else await login(email, password);
      router.push("/");
    } catch (err) {
      setError(err instanceof FirebaseError ? MESSAGES[err.code] ?? err.message : "Qualcosa è andato storto. Riprova.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-art">
        <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 34, lineHeight: 1.1, maxWidth: 460 }}>Tutti i tuoi film e le tue serie, in un posto solo.</div>
        <div style={{ fontSize: 15, lineHeight: 1.55, color: "var(--soft)", maxWidth: 460 }}>Salva quello che vuoi vedere, segna gli episodi e ritrova tutto su ogni dispositivo.</div>
      </div>
      <div className="auth-form">
        <div>
          {!configured && <div className="alert">Firebase non è configurato: compila le variabili NEXT_PUBLIC_FIREBASE_* (vedi README).</div>}
          {user ? (
            <div className="success">
              Hai già fatto l&apos;accesso. <Link href="/" style={{ textDecoration: "underline" }}>Vai alla home</Link>
            </div>
          ) : (
            <>
              <div className="seg" role="tablist" aria-label="Accesso" style={{ width: "100%" }}>
                <button role="tab" aria-selected={!reg} style={{ flex: 1, justifyContent: "center" }} onClick={() => (setMode("login"), setError(""))}>Accedi</button>
                <button role="tab" aria-selected={reg} style={{ flex: 1, justifyContent: "center" }} onClick={() => (setMode("register"), setError(""))}>Registrati</button>
              </div>
              <h1 style={{ fontSize: 32 }}>{reg ? "Crea il tuo account" : "Bentornato"}</h1>
              <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }} noValidate>
                {reg && (
                  <label className="field">Nome utente
                    <input className="input" name="username" autoComplete="username" placeholder="almeno 3 caratteri" required minLength={3} />
                  </label>
                )}
                <label className="field">Email
                  <input className="input" name="email" type="email" autoComplete="email" placeholder="nome@esempio.it" required />
                </label>
                <label className="field">Password
                  <input className="input" name="password" type="password" autoComplete={reg ? "new-password" : "current-password"} placeholder={reg ? "almeno 6 caratteri" : ""} required minLength={6} />
                </label>
                {error && <div className="alert" role="alert">{error}</div>}
                <button type="submit" className="btn btn-primary" disabled={busy || !configured}>{busy ? "Un attimo…" : reg ? "Registrati" : "Accedi"}</button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
