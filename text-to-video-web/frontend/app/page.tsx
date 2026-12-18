"use client";

import { ChangeEvent, DragEvent, FormEvent, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { getCurrentWindow } from "@tauri-apps/api/window";

const API_BASE_URL = "http://localhost:5055";

const voices = [
  { value: "en-US-JennyNeural", label: "Jenny - US English" },
  { value: "en-US-GuyNeural", label: "Guy - US English" },
  { value: "en-GB-SoniaNeural", label: "Sonia - British English" },
  { value: "pt-BR-FranciscaNeural", label: "Francisca - Brazilian Portuguese" },
];

type GenerateResponse = {
  success: boolean;
  videoUrl?: string;
  error?: string;
};

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [voiceName, setVoiceName] = useState(voices[0].value);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  const [runtimeReady, setRuntimeReady] = useState(false);
  const [licenseActive, setLicenseActive] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Starting Audius...");

  async function checkRuntime() {
    try {
      const response = await fetch(`${API_BASE_URL}/api/system/check`);
      const data = await response.json();

      setRuntimeReady(Boolean(data.runtimeReady));
      setStatusMessage(data.runtimeReady ? "Runtime ready" : data.message ?? "Runtime missing");

      return Boolean(data.runtimeReady);
    } catch {
      setRuntimeReady(false);
      setStatusMessage("Runtime check failed");
      return false;
    }
  }

  async function validateLicense() {
    try {
      const response = await fetch(`${API_BASE_URL}/api/license/validate`);
      const data = await response.json();

      setLicenseActive(Boolean(data.active));
      return Boolean(data.active);
    } catch {
      setLicenseActive(false);
      return false;
    }
  }

  useEffect(() => {
    async function startChecks() {
      const runtimeOk = await checkRuntime();
      if (runtimeOk) {
        await validateLicense();
      }
    }

    startChecks();
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    async function setupDrop() {
      unlisten = await getCurrentWindow().onDragDropEvent(async (event) => {
        const payload: any = event.payload;

        if (payload.type !== "drop") return;

        const droppedPath = payload.paths?.[0];

        if (!droppedPath) return;

        if (!droppedPath.toLowerCase().endsWith(".txt")) {
          setError("Only .txt files are supported.");
          return;
        }

        try {
          const text = await readTextFile(droppedPath);
          const fileName = droppedPath.split("/").pop() ?? "notes.txt";

          setFile(new File([text], fileName, { type: "text/plain" }));
          setError(null);
          setVideoUrl(null);
        } catch {
          setError("Could not read dropped file.");
        }
      });
    }

    setupDrop();

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;

    if (!selected) return;

    if (!selected.name.toLowerCase().endsWith(".txt")) {
      setError("Only .txt files are supported.");
      return;
    }

    setFile(selected);
    setError(null);
    setVideoUrl(null);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();

    const dropped = event.dataTransfer.files?.[0] ?? null;

    if (!dropped) return;

    if (!dropped.name.toLowerCase().endsWith(".txt")) {
      setError("Only .txt files are supported.");
      return;
    }

    setFile(dropped);
    setError(null);
    setVideoUrl(null);
  }

  async function generateVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!runtimeReady) {
      setError("Runtime is not ready.");
      return;
    }

    if (!licenseActive) {
      setError("License is inactive.");
      return;
    }

    if (!file) {
      setError("Upload a .txt file first.");
      return;
    }

    setIsGenerating(true);
    setError(null);
    setVideoUrl(null);
    setStatusMessage("Generating video...");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("voiceName", voiceName);

      const response = await fetch(`${API_BASE_URL}/api/video/generate`, {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as GenerateResponse;

      if (!response.ok || !data.success || !data.videoUrl) {
        throw new Error(data.error ?? "Video generation failed.");
      }

      setVideoUrl(`${API_BASE_URL}${data.videoUrl}`);
      setStatusMessage("Video ready");
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Unexpected error.");
      setStatusMessage("Generation failed");
    } finally {
      setIsGenerating(false);
    }
  }

  async function saveVideo() {
    if (!videoUrl) return;

    const savePath = await save({
      defaultPath: `audius-video-${Date.now()}.mp4`,
      filters: [{ name: "MP4 Video", extensions: ["mp4"] }],
    });

    if (!savePath) return;

    await invoke("save_video_from_url", {
      videoUrl,
      savePath,
    });

    alert("Video saved successfully.");
  }

  const canGenerate = runtimeReady && licenseActive && file && !isGenerating;

  return (
    <main className="min-h-screen bg-slate-100 px-6 py-8 text-slate-950">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 rounded-3xl bg-slate-950 p-8 text-white shadow-xl">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400 text-2xl font-black text-slate-950">
              A
            </div>
            <div>
              <h1 className="text-3xl font-black">Audius</h1>
              <p className="text-sm text-slate-300">
                Convert legal notes into highlighted study videos.
              </p>
            </div>
          </div>
        </header>

        <section className="mb-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <p className="text-sm font-bold text-slate-500">Runtime</p>
            <p className={`mt-2 text-xl font-black ${runtimeReady ? "text-green-700" : "text-red-700"}`}>
              {runtimeReady ? "Ready" : "Missing"}
            </p>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <p className="text-sm font-bold text-slate-500">License</p>
            <p className={`mt-2 text-xl font-black ${licenseActive ? "text-green-700" : "text-red-700"}`}>
              {licenseActive ? "Active" : "Inactive"}
            </p>
          </div>
        </section>

        <form onSubmit={generateVideo} className="rounded-3xl bg-white p-8 shadow-xl ring-1 ring-slate-200">
          <h2 className="text-2xl font-black">Create Video</h2>
          <p className="mt-2 text-sm text-slate-600">{statusMessage}</p>

          <label
            onDrop={handleDrop}
            onDragOver={(event) => event.preventDefault()}
            className="mt-6 block cursor-pointer rounded-3xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center transition hover:border-amber-400 hover:bg-amber-50"
          >
            <p className="text-lg font-black">Upload TXT File</p>
            <p className="mt-2 text-sm text-slate-500">
              Drag and drop your notes here, or click to browse.
            </p>

            {file && (
              <p className="mt-4 rounded-xl bg-white px-4 py-3 text-sm font-bold ring-1 ring-slate-200">
                {file.name}
              </p>
            )}

            <input
              type="file"
              accept=".txt,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          <label className="mt-6 block">
            <span className="text-sm font-bold text-slate-700">Voice</span>
            <select
              value={voiceName}
              onChange={(event) => setVoiceName(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-amber-400"
            >
              {voices.map((voice) => (
                <option key={voice.value} value={voice.value}>
                  {voice.label}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <div className="mt-6 rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700 ring-1 ring-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!canGenerate}
            className="mt-6 w-full rounded-2xl bg-amber-400 px-6 py-4 text-base font-black text-slate-950 shadow-lg transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isGenerating ? "Generating..." : "Generate Video"}
          </button>
        </form>

        {videoUrl && (
          <section className="mt-6 rounded-3xl bg-slate-950 p-6 text-white shadow-xl">
            <h2 className="text-2xl font-black">Video Ready</h2>
            <p className="mt-2 text-sm text-slate-300">
              Your video has been generated successfully.
            </p>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <button
                type="button"
                onClick={saveVideo}
                className="rounded-2xl bg-white px-5 py-4 text-sm font-black text-slate-950 hover:bg-amber-100"
              >
                Save Video
              </button>

              <button
                type="button"
                onClick={() => window.open(videoUrl, "_blank")}
                className="rounded-2xl border border-white/20 px-5 py-4 text-sm font-black text-white hover:bg-white/10"
              >
                Preview Video
              </button>
            </div>
          </section>
        )}

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={async () => {
              const runtimeOk = await checkRuntime();
              if (runtimeOk) await validateLicense();
            }}
            className="rounded-xl bg-white px-4 py-2 text-sm font-bold ring-1 ring-slate-200 hover:bg-slate-50"
          >
            Recheck Status
          </button>
        </div>
      </div>
    </main>
  );
}