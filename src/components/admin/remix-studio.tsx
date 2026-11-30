"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  AudioLines,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  GripVertical,
  Library,
  LoaderCircle,
  Music2,
  Pause,
  Plus,
  Play,
  Search,
  Save,
  Scissors,
  Trash2,
  WandSparkles,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { SongDTO } from "@/types";

interface StudioTrack {
  id: string;
  file: File;
  buffer: AudioBuffer;
  peaks: number[];
  start: number;
  end: number;
  timelineStart: number;
  volume: number;
  pan: number;
  pitch: number;
  bass: number;
  mid: number;
  treble: number;
}

const MAX_TRACKS = 8;
const MAX_RENDER_SECONDS = 300;
const PEAK_BARS = 48;
const TIMELINE_PIXELS_PER_SECOND = 12;
const SONGS_PAGE_SIZE = 100;
const SCALE_INTERVALS = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 3, 5, 7, 10],
} as const;
type ScaleName = keyof typeof SCALE_INTERVALS;

interface SongListResponse {
  items: SongDTO[];
  totalPages: number;
  error?: string;
}

interface LiveTrackNodes {
  source: AudioBufferSourceNode;
  bass: BiquadFilterNode;
  mid: BiquadFilterNode;
  treble: BiquadFilterNode;
  panner: StereoPannerNode;
  gain: GainNode;
  trimStart: number;
  trimEnd: number;
  timelineStart: number;
}

interface LivePreview {
  context: AudioContext;
  master: DynamicsCompressorNode;
  tracks: Map<string, LiveTrackNodes>;
  startTime: number;
  startPosition: number;
  timer: number | null;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function createTrack(file: File, buffer: AudioBuffer): StudioTrack {
  return {
    id: crypto.randomUUID(),
    file,
    buffer,
    peaks: getPeaks(buffer),
    start: 0,
    end: buffer.duration,
    timelineStart: 0,
    volume: 0.8,
    pan: 0,
    pitch: 0,
    bass: 0,
    mid: 0,
    treble: 0,
  };
}

function getTrackDuration(track: StudioTrack, tempo: number): number {
  const rate = (tempo / 100) * 2 ** (track.pitch / 12);
  return Math.max(0, (track.end - track.start) / rate);
}

function getTimelineDuration(tracks: StudioTrack[], tempo: number): number {
  return Math.max(0, ...tracks.map((track) => track.timelineStart + getTrackDuration(track, tempo)));
}

function appendTracks(
  current: StudioTrack[],
  additions: StudioTrack[],
  tempo: number,
): StudioTrack[] {
  let position = getTimelineDuration(current, tempo);
  const appended = additions.slice(0, Math.max(0, MAX_TRACKS - current.length)).map((track) => {
    const placed = { ...track, timelineStart: position };
    position += getTrackDuration(track, tempo);
    return placed;
  });
  return [...current, ...appended];
}

function joinTracks(tracks: StudioTrack[], tempo: number): StudioTrack[] {
  let position = 0;
  return tracks.map((track) => {
    const joined = { ...track, timelineStart: position };
    position += getTrackDuration(track, tempo);
    return joined;
  });
}

function updateLiveTrack(
  nodes: LiveTrackNodes,
  track: StudioTrack,
  tempo: number,
  context: AudioContext,
): void {
  const now = context.currentTime;
  const smooth = (param: AudioParam, value: number) => {
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, 0.015);
  };

  smooth(nodes.source.playbackRate, (tempo / 100) * 2 ** (track.pitch / 12));
  smooth(nodes.bass.gain, track.bass);
  smooth(nodes.mid.gain, track.mid);
  smooth(nodes.treble.gain, track.treble);
  smooth(nodes.panner.pan, track.pan);
  smooth(nodes.gain.gain, track.volume);
  nodes.trimStart = track.start;
  nodes.trimEnd = track.end;
  nodes.timelineStart = track.timelineStart;
}

function disconnectLiveTrack(nodes: LiveTrackNodes): void {
  nodes.source.onended = null;
  try {
    nodes.source.stop();
  } catch {
    // The source may have already ended.
  }
  nodes.source.disconnect();
  nodes.bass.disconnect();
  nodes.mid.disconnect();
  nodes.treble.disconnect();
  nodes.panner.disconnect();
  nodes.gain.disconnect();
}

function createLiveTrack(
  preview: LivePreview,
  track: StudioTrack,
  tempo: number,
  timelinePosition: number,
  onEnded: (id: string, source: AudioBufferSourceNode) => void,
): LiveTrackNodes | null {
  const rate = (tempo / 100) * 2 ** (track.pitch / 12);
  const localPosition = Math.max(0, timelinePosition - track.timelineStart);
  const offset = track.start + localPosition * rate;
  if (track.end <= track.start || offset >= track.end) return null;

  const { context } = preview;
  const source = context.createBufferSource();
  source.buffer = track.buffer;
  source.playbackRate.value = rate;

  const bass = context.createBiquadFilter();
  bass.type = "lowshelf";
  bass.frequency.value = 200;
  bass.gain.value = track.bass;

  const mid = context.createBiquadFilter();
  mid.type = "peaking";
  mid.frequency.value = 1000;
  mid.Q.value = 0.8;
  mid.gain.value = track.mid;

  const treble = context.createBiquadFilter();
  treble.type = "highshelf";
  treble.frequency.value = 4000;
  treble.gain.value = track.treble;

  const panner = context.createStereoPanner();
  panner.pan.value = track.pan;
  const gain = context.createGain();
  gain.gain.value = track.volume;

  source.connect(bass);
  bass.connect(mid);
  mid.connect(treble);
  treble.connect(panner);
  panner.connect(gain);
  gain.connect(preview.master);

  const nodes: LiveTrackNodes = {
    source,
    bass,
    mid,
    treble,
    panner,
    gain,
    trimStart: track.start,
    trimEnd: track.end,
    timelineStart: track.timelineStart,
  };
  source.onended = () => onEnded(track.id, source);
  const delay = Math.max(0, track.timelineStart - timelinePosition);
  source.start(context.currentTime + 0.01 + delay, offset, Math.max(0, track.end - offset));
  return nodes;
}

function getPeaks(buffer: AudioBuffer): number[] {
  const channelCount = buffer.numberOfChannels;
  const samplesPerBar = Math.max(1, Math.floor(buffer.length / PEAK_BARS));

  return Array.from({ length: PEAK_BARS }, (_, bar) => {
    const start = bar * samplesPerBar;
    const end = Math.min(buffer.length, start + samplesPerBar);
    const stride = Math.max(1, Math.floor((end - start) / 512));
    let peak = 0;

    for (let channel = 0; channel < channelCount; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let index = start; index < end; index += stride) {
        peak = Math.max(peak, Math.abs(samples[index]));
      }
    }

    return peak;
  });
}

async function encodeWav(buffer: AudioBuffer): Promise<Blob> {
  const channels = Math.min(buffer.numberOfChannels, 2);
  const sampleCount = buffer.length;
  const bytesPerSample = 2;
  const dataSize = sampleCount * channels * bytesPerSample;
  const bytes = new ArrayBuffer(44 + dataSize);
  const view = new DataView(bytes);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index++) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };

  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataSize, true);

  const channelData = Array.from({ length: channels }, (_, channel) =>
    buffer.getChannelData(channel),
  );
  for (let chunkStart = 0; chunkStart < sampleCount; chunkStart += 65_536) {
    const chunkEnd = Math.min(sampleCount, chunkStart + 65_536);
    for (let sample = chunkStart; sample < chunkEnd; sample++) {
      for (let channel = 0; channel < channels; channel++) {
        const value = Math.max(-1, Math.min(1, channelData[channel][sample]));
        const offset = 44 + (sample * channels + channel) * bytesPerSample;
        view.setInt16(offset, value < 0 ? value * 0x8000 : value * 0x7fff, true);
      }
    }
    if (chunkEnd < sampleCount) await yieldToBrowser();
  }

  return new Blob([bytes], { type: "audio/wav" });
}

async function renderMix(tracks: StudioTrack[], tempo: number): Promise<Blob> {
  const prepared = tracks
    .map((track) => ({
      track,
      rate: (tempo / 100) * 2 ** (track.pitch / 12),
    }))
    .filter(({ track }) => track.end > track.start);
  const duration = Math.max(
    0,
    ...prepared.map(
      ({ track, rate }) => track.timelineStart + (track.end - track.start) / rate,
    ),
  );

  if (!prepared.length || duration <= 0) {
    throw new Error("Hãy chọn khoảng cắt hợp lệ cho ít nhất một track.");
  }
  if (duration > MAX_RENDER_SECONDS) {
    throw new Error("Bản phối tối đa 5 phút. Hãy rút ngắn khoảng cắt trước khi xuất.");
  }

  const sampleRate = 32000;
  const offline = new OfflineAudioContext(
    2,
    Math.ceil(duration * sampleRate),
    sampleRate,
  );

  for (const { track, rate } of prepared) {
    const source = offline.createBufferSource();
    source.buffer = track.buffer;
    source.playbackRate.value = rate;

    const bass = offline.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 200;
    bass.gain.value = track.bass;

    const mid = offline.createBiquadFilter();
    mid.type = "peaking";
    mid.frequency.value = 1000;
    mid.Q.value = 0.8;
    mid.gain.value = track.mid;

    const treble = offline.createBiquadFilter();
    treble.type = "highshelf";
    treble.frequency.value = 4000;
    treble.gain.value = track.treble;

    const panner = offline.createStereoPanner();
    panner.pan.value = track.pan;
    const gain = offline.createGain();
    gain.gain.value = track.volume;

    source.connect(bass);
    bass.connect(mid);
    mid.connect(treble);
    treble.connect(panner);
    panner.connect(gain);
    gain.connect(offline.destination);
    source.start(track.timelineStart, track.start, track.end - track.start);
  }

  return encodeWav(await offline.startRendering());
}

function estimateBpm(buffer: AudioBuffer, start: number, end: number): number {
  const frameSize = Math.max(1, Math.floor(buffer.sampleRate * 0.02));
  const frameCount = Math.min(
    750,
    Math.floor(((end - start) * buffer.sampleRate) / frameSize),
  );
  const startSample = Math.floor(start * buffer.sampleRate);
  const energy = new Float32Array(frameCount);

  for (let frame = 0; frame < frameCount; frame++) {
    const first = startSample + frame * frameSize;
    const last = Math.min(buffer.length, first + frameSize);
    let sum = 0;
    let count = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let sample = first; sample < last; sample++) {
        sum += Math.abs(samples[sample]);
        count++;
      }
    }
    energy[frame] = count ? sum / count : 0;
  }

  if (frameCount < 100) return 120;
  const onset = new Float32Array(frameCount);
  for (let frame = 1; frame < frameCount; frame++) {
    onset[frame] = Math.max(0, energy[frame] - energy[frame - 1]);
  }

  let bestLag = 0;
  let bestScore = 0;
  for (let lag = 17; lag <= 50; lag++) {
    let correlation = 0;
    let leftPower = 0;
    let rightPower = 0;
    for (let frame = lag; frame < frameCount; frame++) {
      correlation += onset[frame] * onset[frame - lag];
      leftPower += onset[frame] ** 2;
      rightPower += onset[frame - lag] ** 2;
    }
    const score = correlation / (Math.sqrt(leftPower * rightPower) || 1);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  return bestLag ? Math.round(60 / (bestLag * 0.02)) : 120;
}

async function createCenterReducedTrack(source: StudioTrack): Promise<StudioTrack> {
  if (source.buffer.numberOfChannels < 2) {
    throw new Error("Tách giọng kiểu stereo cần bài nhạc có ít nhất 2 kênh.");
  }

  const duration = source.end - source.start;
  if (duration <= 0 || duration > MAX_RENDER_SECONDS) {
    throw new Error("Đoạn xử lý phải dài từ 0 đến 5 phút.");
  }

  const sampleRate = 22050;
  const offline = new OfflineAudioContext(
    2,
    Math.ceil(duration * sampleRate),
    sampleRate,
  );
  const sourceNode = offline.createBufferSource();
  sourceNode.buffer = source.buffer;
  const splitter = offline.createChannelSplitter(2);
  const left = offline.createGain();
  left.gain.value = 0.5;
  const right = offline.createGain();
  right.gain.value = -0.5;
  const sum = offline.createGain();
  const merger = offline.createChannelMerger(2);

  sourceNode.connect(splitter);
  splitter.connect(left, 0);
  splitter.connect(right, 1);
  left.connect(sum);
  right.connect(sum);
  sum.connect(merger, 0, 0);
  sum.connect(merger, 0, 1);
  merger.connect(offline.destination);
  sourceNode.start(0, source.start, duration);
  const reduced = await offline.startRendering();

  const title = source.file.name.replace(/\.[^.]+$/, "");
  const file = new File([], `${title} - giảm giọng stereo.wav`, { type: "audio/wav" });
  return { ...createTrack(file, reduced), timelineStart: source.timelineStart };
}

async function generateMelodyBuffer(
  duration: number,
  bpm: number,
  rootMidi: number,
  scaleName: ScaleName,
): Promise<AudioBuffer> {
  const sampleRate = 22050;
  const outputDuration = Math.min(duration, MAX_RENDER_SECONDS);
  const offline = new OfflineAudioContext(
    2,
    Math.ceil(outputDuration * sampleRate),
    sampleRate,
  );
  const scale = SCALE_INTERVALS[scaleName];
  const phrase = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 5, 4, 3, 2, 1, 2];
  const beatSeconds = 60 / bpm;
  const stepSeconds = beatSeconds / 2;
  const steps = Math.ceil(outputDuration / stepSeconds);

  for (let step = 0; step < steps; step++) {
    if (step > 0 && step % 128 === 0) await yieldToBrowser();
    const when = step * stepSeconds;
    const stepInPhrase = step % phrase.length;
    if (stepInPhrase === 7 || stepInPhrase === 15) continue;

    const degree = phrase[stepInPhrase] % scale.length;
    const octave = stepInPhrase >= 8 && degree >= 3 ? 12 : 0;
    const midi = rootMidi + scale[degree] + octave;
    const noteDuration = Math.min(beatSeconds * 0.42, outputDuration - when);
    if (noteDuration <= 0) continue;

    const oscillator = offline.createOscillator();
    oscillator.type = "triangle";
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);

    const envelope = offline.createGain();
    const attack = Math.min(0.025, noteDuration * 0.2);
    const release = Math.min(0.08, noteDuration * 0.3);
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.linearRampToValueAtTime(0.12, when + attack);
    envelope.gain.setValueAtTime(0.12, Math.max(when + attack, when + noteDuration - release));
    envelope.gain.linearRampToValueAtTime(0.0001, when + noteDuration);

    oscillator.connect(envelope);
    envelope.connect(offline.destination);
    oscillator.start(when);
    oscillator.stop(when + noteDuration);
  }

  return offline.startRendering();
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60);
  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

export function RemixStudio() {
  const [tracks, setTracks] = useState<StudioTrack[]>([]);
  const [tempo, setTempo] = useState(100);
  const [rendering, setRendering] = useState(false);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputTitle, setOutputTitle] = useState("Bản phối mới");
  const [outputArtist, setOutputArtist] = useState("");
  const [savingMix, setSavingMix] = useState(false);
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null);
  const [dragPreviewStart, setDragPreviewStart] = useState<number | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [librarySongs, setLibrarySongs] = useState<SongDTO[] | null>(null);
  const [libraryPage, setLibraryPage] = useState(1);
  const [libraryTotalPages, setLibraryTotalPages] = useState(1);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [loadingSongId, setLoadingSongId] = useState<string | null>(null);
  const [processingTrackId, setProcessingTrackId] = useState<string | null>(null);
  const [melodyKey, setMelodyKey] = useState(57);
  const [melodyScale, setMelodyScale] = useState<ScaleName>("minor");
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewPosition, setPreviewPosition] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<LivePreview | null>(null);
  const previewStartingRef = useRef(false);
  const previewDurationRef = useRef(0);
  const timelineDragRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    initialStart: number;
    lastStart: number;
  } | null>(null);
  const mixDuration = getTimelineDuration(tracks, tempo);
  const timelineWidthSeconds = Math.max(30, Math.ceil(mixDuration / 5) * 5);

  useEffect(() => {
    previewDurationRef.current = mixDuration;
  }, [mixDuration]);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  useEffect(() => {
    return () => {
      const preview = previewRef.current;
      if (!preview) return;
      previewRef.current = null;
      if (preview.timer !== null) window.clearInterval(preview.timer);
      for (const nodes of preview.tracks.values()) disconnectLiveTrack(nodes);
      preview.tracks.clear();
      if (preview.context.state !== "closed") {
        void preview.context.close().catch(() => undefined);
      }
    };
  }, []);

  const closePreview = useCallback((preview: LivePreview, position: number) => {
    if (previewRef.current !== preview) return;
    previewRef.current = null;
    if (preview.timer !== null) window.clearInterval(preview.timer);
    for (const nodes of preview.tracks.values()) disconnectLiveTrack(nodes);
    preview.tracks.clear();
    if (preview.context.state !== "closed") {
      void preview.context.close().catch(() => undefined);
    }
    setPreviewPlaying(false);
    setPreviewPosition(Math.max(0, Math.min(position, previewDurationRef.current)));
  }, []);

  const handlePreviewTrackEnded = useCallback((
    preview: LivePreview,
    trackId: string,
    source: AudioBufferSourceNode,
  ) => {
    if (previewRef.current !== preview) return;
    const nodes = preview.tracks.get(trackId);
    if (!nodes || nodes.source !== source) return;

    disconnectLiveTrack(nodes);
    preview.tracks.delete(trackId);
    if (preview.tracks.size === 0) {
      closePreview(preview, previewDurationRef.current);
    }
  }, [closePreview]);

  async function startPreview(position = previewPosition) {
    if (previewRef.current || previewStartingRef.current) return;
    if (!tracks.length) {
      toast.error("Hãy thêm ít nhất một track để nghe thử.");
      return;
    }

    const startPosition = position >= mixDuration ? 0 : Math.max(0, position);
    let context: AudioContext | null = null;
    previewStartingRef.current = true;
    try {
      context = new AudioContext();
      await context.resume();
    } catch (error) {
      if (context && context.state !== "closed") {
        void context.close().catch(() => undefined);
      }
      toast.error(error instanceof Error ? error.message : "Không thể mở trình phát thử.");
      return;
    } finally {
      previewStartingRef.current = false;
    }

    if (!context) return;
    const master = context.createDynamicsCompressor();
    master.threshold.value = -3;
    master.knee.value = 6;
    master.ratio.value = 8;
    master.attack.value = 0.003;
    master.release.value = 0.2;
    master.connect(context.destination);

    const preview: LivePreview = {
      context,
      master,
      tracks: new Map(),
      startTime: context.currentTime,
      startPosition,
      timer: null,
    };
    previewRef.current = preview;

    for (const track of tracks) {
      const nodes = createLiveTrack(
        preview,
        track,
        tempo,
        startPosition,
        (id, source) => handlePreviewTrackEnded(preview, id, source),
      );
      if (nodes) preview.tracks.set(track.id, nodes);
    }

    if (!preview.tracks.size) {
      closePreview(preview, 0);
      toast.error("Không có track nào trong khoảng phát đã chọn.");
      return;
    }

    setPreviewPosition(startPosition);
    setPreviewPlaying(true);
    preview.timer = window.setInterval(() => {
      if (previewRef.current !== preview) return;
      const elapsed = preview.context.currentTime - preview.startTime;
      setPreviewPosition(
        Math.min(previewDurationRef.current, preview.startPosition + elapsed),
      );
    }, 250);
  }

  function togglePreview() {
    const preview = previewRef.current;
    if (preview) {
      const position =
        preview.startPosition + Math.max(0, preview.context.currentTime - preview.startTime);
      closePreview(preview, position);
      return;
    }
    void startPreview();
  }

  function updateTrack(id: string, values: Partial<StudioTrack>) {
    setTracks((current) =>
      current.map((track) => (track.id === id ? { ...track, ...values } : track)),
    );
    setOutputUrl(null);
    setOutputBlob(null);
  }

  function duplicateTrack(track: StudioTrack) {
    if (tracks.length >= MAX_TRACKS) return;

    const duplicate = { ...track, id: crypto.randomUUID() };
    setTracks((current) => appendTracks(current, [duplicate], tempo));
    clearRenderedMix();
    toast.success("Đã thêm lại bài này thành một đoạn mới. Hãy chỉnh điểm cắt cho đoạn.");
  }

  function moveTrackInOrder(index: number, offset: -1 | 1) {
    setTracks((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;

      const ordered = [...current];
      const [track] = ordered.splice(index, 1);
      if (!track) return current;
      ordered.splice(target, 0, track);
      return joinTracks(ordered, tempo);
    });
    clearRenderedMix();
  }

  function clearRenderedMix() {
    setOutputUrl(null);
    setOutputBlob(null);
  }

  async function loadLibrary(page = 1, query = libraryQuery) {
    setLibraryLoading(true);
    try {
      const params = new URLSearchParams({
        scope: "all",
        page: String(page),
        pageSize: String(SONGS_PAGE_SIZE),
      });
      if (query.trim()) params.set("q", query.trim());

      const response = await fetch(`/api/songs?${params.toString()}`);
      const data = (await response.json()) as SongListResponse;
      if (!response.ok) {
        throw new Error(data.error ?? "Không tải được thư viện nhạc.");
      }
      if (!Array.isArray(data.items) || typeof data.totalPages !== "number") {
        throw new Error("Dữ liệu thư viện nhạc không hợp lệ.");
      }

      setLibrarySongs(data.items);
      setLibraryPage(page);
      setLibraryTotalPages(data.totalPages);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không tải được thư viện nhạc.");
    } finally {
      setLibraryLoading(false);
    }
  }

  function toggleLibrary() {
    const opening = !libraryOpen;
    setLibraryOpen(opening);
    if (opening && librarySongs === null) void loadLibrary(1, "");
  }

  async function addLibrarySong(song: SongDTO) {
    if (tracks.length >= MAX_TRACKS || loadingSongId) return;
    if (song.sourceType !== "UPLOADED" || !song.streamUrl) {
      toast.error("Studio chỉ phối được file đã tải lên thư viện; nhạc nhúng từ nền tảng không thể tách audio.");
      return;
    }

    setLoadingSongId(song.id);
    const context = new AudioContext();
    try {
      const sourceUrl = new URL(song.streamUrl, window.location.origin);
      if (sourceUrl.protocol !== "https:" && sourceUrl.origin !== window.location.origin) {
        throw new Error("Đường dẫn file trong thư viện không an toàn.");
      }

      const response = await fetch(sourceUrl);
      if (!response.ok) {
        throw new Error(`Không tải được file (${response.status}).`);
      }

      const blob = await response.blob();
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      const file = new File([blob], song.title, { type: blob.type || "audio/mpeg" });
      setTracks((current) => appendTracks(current, [createTrack(file, buffer)], tempo));
      clearRenderedMix();
      toast.success(`Đã thêm “${song.title}” vào bàn phối.`);
    } catch (error) {
      toast.error(
        error instanceof TypeError
          ? "Không đọc được file từ storage. Hãy kiểm tra định dạng file và cấu hình CORS."
          : error instanceof Error
            ? error.message
            : "Không thể thêm bài nhạc từ thư viện.",
      );
    } finally {
      await context.close();
      setLoadingSongId(null);
    }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const remaining = MAX_TRACKS - tracks.length;
    if (remaining <= 0) {
      toast.error(`Studio hỗ trợ tối đa ${MAX_TRACKS} track.`);
      return;
    }

    const selected = Array.from(files).slice(0, remaining);
    const context = new AudioContext();
    const decoded: StudioTrack[] = [];

    try {
      for (const file of selected) {
        if (!file.type.startsWith("audio/")) {
          toast.error(`${file.name}: định dạng này không phải file âm thanh.`);
          continue;
        }

        try {
          const buffer = await context.decodeAudioData(await file.arrayBuffer());
          decoded.push(createTrack(file, buffer));
        } catch {
          toast.error(`Không đọc được file ${file.name}. Hãy thử MP3 hoặc WAV.`);
        }
      }
    } finally {
      await context.close();
    }

    if (decoded.length) {
      setTracks((current) => appendTracks(current, decoded, tempo));
      clearRenderedMix();
    }
  }

  async function addCenterReducedTrack(track: StudioTrack) {
    if (tracks.length >= MAX_TRACKS || processingTrackId) {
      toast.error(`Bàn phối hỗ trợ tối đa ${MAX_TRACKS} track.`);
      return;
    }

    setProcessingTrackId(track.id);
    try {
      const reducedTrack = await createCenterReducedTrack(track);
      setTracks((current) =>
        current.length < MAX_TRACKS ? [...current, reducedTrack] : current,
      );
      clearRenderedMix();
      toast.success("Đã thêm track giảm giọng trung tâm.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể xử lý track.");
    } finally {
      setProcessingTrackId(null);
    }
  }

  async function addGeneratedMelody(track: StudioTrack) {
    if (tracks.length >= MAX_TRACKS || processingTrackId) {
      toast.error(`Bàn phối hỗ trợ tối đa ${MAX_TRACKS} track.`);
      return;
    }

    setProcessingTrackId(track.id);
    try {
      const duration = track.end - track.start;
      if (duration <= 0 || duration > MAX_RENDER_SECONDS) {
        throw new Error("Đoạn tạo giai điệu phải dài từ 0 đến 5 phút.");
      }

      const bpm = estimateBpm(track.buffer, track.start, track.end);
      const buffer = await generateMelodyBuffer(duration, bpm, melodyKey, melodyScale);
      const title = track.file.name.replace(/\.[^.]+$/, "");
      const file = new File([], `${title} - giai điệu remix.wav`, { type: "audio/wav" });
      const melodyTrack = { ...createTrack(file, buffer), timelineStart: track.timelineStart };
      setTracks((current) =>
        current.length < MAX_TRACKS ? [...current, melodyTrack] : current,
      );
      clearRenderedMix();
      toast.success(`Đã tạo giai điệu ${melodyScale} khoảng ${bpm} BPM.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể tạo giai điệu.");
    } finally {
      setProcessingTrackId(null);
    }
  }

  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;

    const timelinePosition =
      preview.startPosition + Math.max(0, preview.context.currentTime - preview.startTime);
    const currentIds = new Set(tracks.map((track) => track.id));

    for (const [id, nodes] of preview.tracks) {
      if (currentIds.has(id)) continue;
      disconnectLiveTrack(nodes);
      preview.tracks.delete(id);
    }

    for (const track of tracks) {
      let nodes = preview.tracks.get(track.id);
      if (
        nodes &&
        (nodes.trimStart !== track.start ||
          nodes.trimEnd !== track.end ||
          nodes.timelineStart !== track.timelineStart)
      ) {
        disconnectLiveTrack(nodes);
        preview.tracks.delete(track.id);
        nodes = undefined;
      }

      if (!nodes) {
        nodes =
          createLiveTrack(
            preview,
            track,
            tempo,
            timelinePosition,
            (id, source) => handlePreviewTrackEnded(preview, id, source),
          ) ?? undefined;
        if (nodes) preview.tracks.set(track.id, nodes);
      }

      if (nodes) updateLiveTrack(nodes, track, tempo, preview.context);
    }

    if (!preview.tracks.size) {
      closePreview(preview, Math.min(timelinePosition, previewDurationRef.current));
    }
  }, [tracks, tempo, closePreview, handlePreviewTrackEnded]);

  async function createMix() {
    if (!tracks.length) {
      toast.error("Hãy thêm ít nhất một file âm thanh.");
      return;
    }

    setRendering(true);
    clearRenderedMix();
    try {
      const blob = await renderMix(tracks, tempo);
      setOutputBlob(blob);
      setOutputUrl(URL.createObjectURL(blob));
      toast.success("Đã tạo bản phối WAV.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể tạo bản phối.");
    } finally {
      setRendering(false);
    }
  }

  function moveClipPointer(event: React.PointerEvent<HTMLButtonElement>, track: StudioTrack) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    timelineDragRef.current = {
      id: track.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      initialStart: track.timelineStart,
      lastStart: track.timelineStart,
    };
    setDraggingClipId(track.id);
    setDragPreviewStart(track.timelineStart);
  }

  function updateClipPointer(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = timelineDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const maxStart = Math.max(MAX_RENDER_SECONDS, timelineWidthSeconds);
    const nextStart = Math.max(
      0,
      Math.min(
        maxStart,
        Math.round((drag.initialStart + (event.clientX - drag.startX) / TIMELINE_PIXELS_PER_SECOND) * 4) / 4,
      ),
    );
    if (nextStart === drag.lastStart) return;
    drag.lastStart = nextStart;
    setDragPreviewStart(nextStart);
  }

  function finishClipPointer(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = timelineDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved = drag.lastStart !== drag.initialStart;
    if (moved) {
      setTracks((current) =>
        current.map((track) =>
          track.id === drag.id ? { ...track, timelineStart: drag.lastStart } : track,
        ),
      );
      clearRenderedMix();
    }
    timelineDragRef.current = null;
    setDraggingClipId(null);
    setDragPreviewStart(null);
  }

  function moveClipWithKeyboard(track: StudioTrack, delta: number) {
    updateTrack(track.id, {
      timelineStart: Math.max(0, Math.round((track.timelineStart + delta) * 4) / 4),
    });
  }

  function joinTracksWithoutGaps() {
    setTracks((current) => joinTracks(current, tempo));
    clearRenderedMix();
  }

  async function saveMixToLibrary() {
    if (!outputBlob || !outputTitle.trim()) {
      toast.error("Hãy tạo bản phối và nhập tên bài trước khi lưu.");
      return;
    }

    setSavingMix(true);
    let uploadedFile = false;
    try {
      const safeFileName = outputTitle.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-");
      const file = new File([outputBlob], `${safeFileName || "ban-phoi"}.wav`, {
        type: "audio/wav",
      });
      const uploadForm = new FormData();
      uploadForm.append("file", file);
      uploadForm.append("kind", "audio");

      const uploadResponse = await fetch("/api/upload", { method: "POST", body: uploadForm });
      const uploadData = (await uploadResponse.json().catch(() => ({}))) as {
        url?: string;
        key?: string;
        size?: number;
        contentType?: string;
        error?: string;
      };
      if (!uploadResponse.ok) {
        throw new Error(uploadData.error ?? "Không tải được bản phối lên storage.");
      }
      uploadedFile = true;
      if (!uploadData.url || !uploadData.key) {
        throw new Error("Storage đã nhận file nhưng không trả về thông tin bài nhạc.");
      }

      const songResponse = await fetch("/api/songs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: outputTitle.trim(),
          artist: outputArtist.trim(),
          album: "",
          description: "Bản phối được tạo trong Remix Studio.",
          durationSeconds: Math.ceil(mixDuration),
          sourceType: "UPLOADED",
          sourceId: "",
          sourceUrl: "",
          streamUrl: uploadData.url,
          embedUrl: "",
          playbackType: "DIRECT",
          tags: ["Remix"],
          isPublished: true,
          mimeType: uploadData.contentType ?? "audio/wav",
          fileSizeBytes: uploadData.size ?? file.size,
          storageKey: uploadData.key,
        }),
      });
      const songData = (await songResponse.json().catch(() => ({}))) as { error?: string };
      if (!songResponse.ok) {
        throw new Error(songData.error ?? "Không tạo được bài nhạc trong thư viện.");
      }

      toast.success("Đã lưu bản phối thành bài nhạc trong thư viện.");
      if (libraryOpen) {
        void loadLibrary(1, libraryQuery);
      } else {
        setLibrarySongs(null);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không thể lưu bản phối.";
      toast.error(
        uploadedFile
          ? `${message} File WAV đã tải lên storage nhưng bài nhạc chưa được tạo.`
          : message,
      );
    } finally {
      setSavingMix(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 text-primary">
            <AudioLines className="size-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Remix Studio</span>
          </div>
          <h1 className="text-xl font-semibold sm:text-2xl">Phòng làm nhạc</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Dùng nhạc trong thư viện hoặc file trên thiết bị để phối, chỉnh âm, nghe thử và lưu WAV thành bài hát.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={toggleLibrary}>
            <Library /> {libraryOpen ? "Đóng thư viện" : "Thêm từ thư viện"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={tracks.length >= MAX_TRACKS}
          >
            <Plus /> Tải file âm thanh
          </Button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="audio/*"
          multiple
          className="hidden"
          onChange={(event) => {
            void addFiles(event.target.files);
            event.currentTarget.value = "";
          }}
        />
      </header>

      {libraryOpen ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Library className="size-4 text-primary" /> Nhạc trong dự án
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void loadLibrary(1, libraryQuery);
              }}
            >
              <Input
                type="search"
                value={libraryQuery}
                maxLength={200}
                onChange={(event) => setLibraryQuery(event.target.value)}
                placeholder="Tìm tên bài, nghệ sĩ, album..."
                aria-label="Tìm nhạc trong dự án"
              />
              <Button type="submit" variant="outline" disabled={libraryLoading}>
                {libraryLoading ? <LoaderCircle className="animate-spin" /> : <Search />}
                Tìm
              </Button>
            </form>

            <p className="text-[11px] text-muted-foreground">
              Chỉ phối được file âm thanh đã tải lên thư viện. Bài nhúng YouTube, SoundCloud hoặc
              TikTok không có file audio để đưa vào timeline.
            </p>
            <Button asChild type="button" variant="link" size="sm" className="h-auto px-0">
              <Link href="/admin/music/new">Tải nhạc lên thư viện</Link>
            </Button>

            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {libraryLoading && !librarySongs?.length ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  <LoaderCircle className="mr-2 inline size-4 animate-spin" />
                  Đang tải thư viện...
                </p>
              ) : librarySongs?.length ? (
                librarySongs.map((song) => {
                  const canMix = song.sourceType === "UPLOADED" && Boolean(song.streamUrl);
                  return (
                    <div
                      key={song.id}
                      className="flex items-center gap-3 rounded-lg border border-border/70 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{song.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {song.artist || "Không rõ nghệ sĩ"}
                          {song.album ? ` · ${song.album}` : ""}
                          {!song.isPublished ? " · Bản nháp" : ""}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={canMix ? "outline" : "ghost"}
                        disabled={!canMix || tracks.length >= MAX_TRACKS || Boolean(loadingSongId)}
                        onClick={() => void addLibrarySong(song)}
                        title={canMix ? "Thêm vào bàn phối" : "Nguồn nhúng không thể phối"}
                      >
                        {loadingSongId === song.id ? (
                          <LoaderCircle className="animate-spin" />
                        ) : (
                          <Plus />
                        )}
                        {canMix ? "Thêm" : "Không hỗ trợ"}
                      </Button>
                    </div>
                  );
                })
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {libraryLoading ? "Đang tìm..." : "Không tìm thấy bài nhạc trong thư viện."}
                </p>
              )}
            </div>

            {libraryTotalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-border/70 pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={libraryLoading || libraryPage <= 1}
                  onClick={() => void loadLibrary(libraryPage - 1)}
                >
                  Trang trước
                </Button>
                <span className="text-xs text-muted-foreground">
                  Trang {libraryPage} / {libraryTotalPages}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={libraryLoading || libraryPage >= libraryTotalPages}
                  onClick={() => void loadLibrary(libraryPage + 1)}
                >
                  Trang sau
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Music2 className="size-4 text-primary" /> Bàn phối
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 pt-0">
          <div className="space-y-2 rounded-xl border border-border/70 bg-surface/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">Timeline ghép nhạc</p>
                <p className="text-[11px] text-muted-foreground">
                  Thêm lại một bài để chọn đoạn khác; dùng mũi tên sắp xếp thứ tự, chỉnh điểm cắt rồi bấm “Nối sát”.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={tracks.length < 2}
                onClick={joinTracksWithoutGaps}
              >
                <GripVertical /> Nối sát
              </Button>
            </div>

            {tracks.length ? (
              <div className="overflow-x-auto rounded-lg border border-border/60">
                <div
                  className="relative min-w-full bg-background/60"
                  style={{
                    width: `${timelineWidthSeconds * TIMELINE_PIXELS_PER_SECOND}px`,
                    minHeight: `${28 + tracks.length * 48}px`,
                  }}
                >
                  <div className="relative h-7 border-b border-border/60">
                    {Array.from(
                      { length: Math.floor(timelineWidthSeconds / 10) + 1 },
                      (_, index) => index * 10,
                    ).map((second) => (
                      <span
                        key={second}
                        className="absolute top-1 text-[10px] tabular-nums text-muted-foreground"
                        style={{ left: `${second * TIMELINE_PIXELS_PER_SECOND + 3}px` }}
                      >
                        {formatTime(second)}
                      </span>
                    ))}
                  </div>
                  {tracks.map((track, index) => {
                    const clipStart =
                      draggingClipId === track.id && dragPreviewStart !== null
                        ? dragPreviewStart
                        : track.timelineStart;
                    const clipDuration = getTrackDuration(track, tempo);
                    return (
                      <div
                        key={track.id}
                        className="relative h-12 border-b border-border/40 last:border-0"
                        aria-label={`Timeline track ${index + 1}`}
                      >
                        <button
                          type="button"
                          className={`absolute top-1 flex h-10 items-center gap-1 overflow-hidden rounded-md border px-2 text-left text-[11px] text-primary-foreground shadow-sm touch-none ${
                            draggingClipId === track.id
                              ? "z-10 cursor-grabbing border-primary bg-primary/90"
                              : "cursor-grab border-primary/70 bg-primary/75 hover:bg-primary/85"
                          }`}
                          style={{
                            left: `${clipStart * TIMELINE_PIXELS_PER_SECOND}px`,
                            width: `${Math.max(112, clipDuration * TIMELINE_PIXELS_PER_SECOND)}px`,
                            minWidth: "112px",
                          }}
                          aria-label={`Di chuyển ${track.file.name} trên timeline`}
                          onPointerDown={(event) => moveClipPointer(event, track)}
                          onPointerMove={updateClipPointer}
                          onPointerUp={finishClipPointer}
                          onPointerCancel={finishClipPointer}
                          onKeyDown={(event) => {
                            if (event.key === "ArrowLeft") {
                              event.preventDefault();
                              moveClipWithKeyboard(track, -0.25);
                            } else if (event.key === "ArrowRight") {
                              event.preventDefault();
                              moveClipWithKeyboard(track, 0.25);
                            } else if (event.key === "Home") {
                              event.preventDefault();
                              updateTrack(track.id, { timelineStart: 0 });
                            }
                          }}
                        >
                          <GripVertical className="size-3.5 shrink-0" />
                          <span className="truncate">{track.file.name}</span>
                          <span className="shrink-0 tabular-nums">{formatTime(clipDuration)}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border/60 px-3 py-5 text-center text-xs text-muted-foreground">
                Thêm nhạc để sắp xếp các đoạn trên timeline.
              </p>
            )}
          </div>

          {tracks.length ? (
            tracks.map((track, index) => (
              <section
                key={track.id}
                className="space-y-4 rounded-xl border border-border/70 bg-surface/40 p-3 sm:p-4"
                aria-label={`Track ${index + 1}: ${track.file.name}`}
              >
                <div className="flex items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{track.file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatTime(track.buffer.duration)} · {track.buffer.numberOfChannels} kênh
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Thêm lại đoạn ${index + 1}`}
                      title="Thêm lại bài này để chọn một đoạn khác"
                      disabled={tracks.length >= MAX_TRACKS}
                      onClick={() => duplicateTrack(track)}
                    >
                      <Copy className="text-muted-foreground" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Đưa đoạn ${index + 1} lên trước`}
                      title="Đưa đoạn này lên trước và nối sát các đoạn"
                      disabled={index === 0}
                      onClick={() => moveTrackInOrder(index, -1)}
                    >
                      <ArrowUp className="text-muted-foreground" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Đưa đoạn ${index + 1} xuống sau`}
                      title="Đưa đoạn này xuống sau và nối sát các đoạn"
                      disabled={index === tracks.length - 1}
                      onClick={() => moveTrackInOrder(index, 1)}
                    >
                      <ArrowDown className="text-muted-foreground" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Xóa ${track.file.name}`}
                      onClick={() => {
                        setTracks((current) => current.filter((item) => item.id !== track.id));
                        clearRenderedMix();
                      }}
                    >
                      <Trash2 className="text-muted-foreground" />
                    </Button>
                  </div>
                </div>

                <div className="flex h-10 items-center gap-[3px]" aria-label="Dạng sóng">
                  {track.peaks.map((peak, peakIndex) => (
                    <span
                      key={peakIndex}
                      className="min-w-0 flex-1 rounded-full bg-gradient-brand"
                      style={{ height: `${Math.max(8, peak * 100)}%`, opacity: 0.45 + peak * 0.55 }}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={tracks.length >= MAX_TRACKS || Boolean(processingTrackId)}
                    onClick={() => addCenterReducedTrack(track)}
                    title="Triệt âm thanh ở giữa stereo để giảm giọng hát; không phải tách stem bằng AI"
                  >
                    <WandSparkles /> Giảm giọng (stereo)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={tracks.length >= MAX_TRACKS || Boolean(processingTrackId)}
                    onClick={() => void addGeneratedMelody(track)}
                  >
                    {processingTrackId === track.id ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <Music2 />
                    )}
                    Tạo giai điệu mới
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`start-${track.id}`}>Cắt từ (giây)</Label>
                    <Input
                      id={`start-${track.id}`}
                      type="number"
                      min={0}
                      max={Math.max(0, track.end - 0.1)}
                      step={0.1}
                      value={track.start}
                      onChange={(event) => {
                        const start = Math.max(
                          0,
                          Math.min(Number(event.target.value), track.end - 0.1),
                        );
                        updateTrack(track.id, { start });
                      }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`end-${track.id}`}>Cắt đến (giây)</Label>
                    <Input
                      id={`end-${track.id}`}
                      type="number"
                      min={Math.min(track.start + 0.1, track.buffer.duration)}
                      max={track.buffer.duration}
                      step={0.1}
                      value={track.end}
                      onChange={(event) => {
                        const end = Math.max(
                          track.start + 0.1,
                          Math.min(Number(event.target.value), track.buffer.duration),
                        );
                        updateTrack(track.id, { end });
                      }}
                    />
                  </div>
                </div>

                <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  <RangeControl
                    label="Âm lượng"
                    value={track.volume}
                    min={0}
                    max={1}
                    step={0.01}
                    display={`${Math.round(track.volume * 100)}%`}
                    onChange={(volume) => updateTrack(track.id, { volume })}
                  />
                  <RangeControl
                    label="Pan trái / phải"
                    value={track.pan}
                    min={-1}
                    max={1}
                    step={0.01}
                    display={track.pan === 0 ? "Giữa" : `${Math.round(Math.abs(track.pan) * 100)}% ${track.pan < 0 ? "trái" : "phải"}`}
                    onChange={(pan) => updateTrack(track.id, { pan })}
                  />
                  <RangeControl
                    label="Pitch"
                    value={track.pitch}
                    min={-12}
                    max={12}
                    step={1}
                    display={`${track.pitch > 0 ? "+" : ""}${track.pitch} semitone`}
                    onChange={(pitch) => updateTrack(track.id, { pitch })}
                  />
                </div>

                <details className="group rounded-lg border border-border/60 px-3 py-2">
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground marker:text-primary">
                    EQ · bass / mid / treble
                  </summary>
                  <div className="grid gap-x-5 gap-y-4 pt-4 sm:grid-cols-3">
                    {(["bass", "mid", "treble"] as const).map((band) => (
                      <RangeControl
                        key={band}
                        label={{ bass: "Bass", mid: "Mid", treble: "Treble" }[band]}
                        value={track[band]}
                        min={-12}
                        max={12}
                        step={1}
                        display={`${track[band] > 0 ? "+" : ""}${track[band]} dB`}
                        onChange={(value) => updateTrack(track.id, { [band]: value })}
                      />
                    ))}
                  </div>
                </details>
              </section>
            ))
          ) : (
            <div className="rounded-xl border border-dashed border-border p-8 text-center">
              <AudioLines className="mx-auto mb-3 size-8 text-muted-foreground" />
              <p className="text-sm font-medium">Bắt đầu bằng cách thêm file nhạc</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Thêm nhạc từ thư viện hoặc chọn file trên thiết bị. Tối đa {MAX_TRACKS} track;
                file chỉ được xử lý trong trình duyệt cho đến khi bạn lưu bản phối.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={toggleLibrary}>
                  <Library /> Thêm từ thư viện
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => inputRef.current?.click()}
                >
                  <Plus /> Chọn file trên thiết bị
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-4 border-t border-border/70 pt-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="w-full space-y-2 sm:max-w-xs">
              <div className="flex items-center justify-between">
                <Label htmlFor="master-tempo">Tempo tổng</Label>
                <span className="text-xs tabular-nums text-muted-foreground">{tempo}%</span>
              </div>
              <input
                id="master-tempo"
                type="range"
                min={50}
                max={150}
                step={1}
                value={tempo}
                onChange={(event) => {
                  setTempo(Number(event.target.value));
                  clearRenderedMix();
                }}
                className="w-full accent-primary"
              />
              <p className="text-[11px] text-muted-foreground">
                Tempo và pitch cùng thay đổi tốc độ phát.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="space-y-1">
                  <Label htmlFor="melody-key" className="text-xs">Tông giai điệu</Label>
                  <Select
                    id="melody-key"
                    value={String(melodyKey)}
                    onChange={(event) => setMelodyKey(Number(event.target.value))}
                    options={[
                      { value: "60", label: "C" },
                      { value: "61", label: "C♯" },
                      { value: "62", label: "D" },
                      { value: "63", label: "D♯" },
                      { value: "64", label: "E" },
                      { value: "65", label: "F" },
                      { value: "66", label: "F♯" },
                      { value: "67", label: "G" },
                      { value: "68", label: "G♯" },
                      { value: "69", label: "A" },
                      { value: "70", label: "A♯" },
                      { value: "71", label: "B" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="melody-scale" className="text-xs">Gam</Label>
                  <Select
                    id="melody-scale"
                    value={melodyScale}
                    onChange={(event) => setMelodyScale(event.target.value as ScaleName)}
                    options={[
                      { value: "minor", label: "Thứ" },
                      { value: "major", label: "Trưởng" },
                      { value: "pentatonic", label: "Ngũ cung" },
                    ]}
                  />
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Giai điệu được tạo cục bộ theo BPM ước tính; giảm giọng stereo hoạt động tốt nhất khi
                giọng hát nằm giữa hai kênh.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={previewPlaying ? "secondary" : "outline"}
                onClick={togglePreview}
                disabled={!tracks.length}
                aria-pressed={previewPlaying}
              >
                {previewPlaying ? <Pause /> : <Play />}
                {previewPlaying ? "Tạm dừng nghe" : "Nghe trực tiếp"}
              </Button>
              <span className="self-center text-xs tabular-nums text-muted-foreground">
                {formatTime(previewPosition)} / {formatTime(mixDuration)}
              </span>
              <Button
                type="button"
                variant="gradient"
                onClick={() => void createMix()}
                disabled={!tracks.length || rendering}
              >
                {rendering ? <LoaderCircle className="animate-spin" /> : <WandSparkles />}
                {rendering ? "Đang phối..." : "Tạo bản phối"}
              </Button>
              {outputUrl ? (
                <Button asChild type="button" variant="outline">
                  <a href={outputUrl} download="remix-studio.wav">
                    <Download /> Tải WAV
                  </a>
                </Button>
              ) : null}
              {outputUrl ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void saveMixToLibrary()}
                  disabled={savingMix || !outputBlob}
                >
                  {savingMix ? <LoaderCircle className="animate-spin" /> : <Save />}
                  {savingMix ? "Đang lưu..." : "Lưu vào thư viện"}
                </Button>
              ) : null}
            </div>
          </div>

          {outputUrl ? (
            <div className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-3">
              <p className="flex items-center gap-2 text-xs font-medium text-primary">
                <Scissors className="size-3.5" /> Mix WAV đã render · nghe thử, tải xuống hoặc lưu thành bài hát
              </p>
              <audio className="w-full" controls src={outputUrl}>
                Trình duyệt không hỗ trợ phát audio.
              </audio>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="mix-title" className="text-xs">Tên bài</Label>
                  <Input
                    id="mix-title"
                    value={outputTitle}
                    maxLength={300}
                    onChange={(event) => setOutputTitle(event.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="mix-artist" className="text-xs">Nghệ sĩ (không bắt buộc)</Label>
                  <Input
                    id="mix-artist"
                    value={outputArtist}
                    maxLength={200}
                    onChange={(event) => setOutputArtist(event.target.value)}
                  />
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Khi lưu, WAV sẽ được tải lên storage và tạo thành bài nhạc đã xuất bản trong thư viện.
              </p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  const id = useId();

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs">{label}</Label>
        <span className="text-[11px] tabular-nums text-muted-foreground">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-primary"
      />
    </div>
  );
}
