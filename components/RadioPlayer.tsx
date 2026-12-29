"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

type Song = {
  id: number;
  title: string;
  artist: string;
  src: string;
  artwork: string;
};

const songs: Song[] = [
  {
    id: 1,
    title: "BADDEST I DONE SEEN",
    artist: "LIT SPINNA",
    src: "/music/test-song.mp3",
    artwork: "/artwork/cover-1.jpg",
  },
  {
    id: 2,
    title: "Test Song 2",
    artist: "Local Artist",
    src: "/music/test-song-2.mp3",
    artwork: "/artwork/cover-2.jpg",
  },
  {
    id: 3,
    title: "Test Song 3",
    artist: "Local Artist",
    src: "/music/test-song-3.mp3",
    artwork: "/artwork/cover-3.jpg",
  },
  {
    id: 4,
    title: "Test Song 4",
    artist: "Local Artist",
    src: "/music/test-song-4.mp3",
    artwork: "/artwork/cover-4.jpg",
  },
];

function shuffleSongs(excludeIndex?: number): number[] {
  const indexes = songs.map((_, index) => index);

  for (let i = indexes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
  }

  if (
    excludeIndex !== undefined &&
    indexes.length > 1 &&
    indexes[0] === excludeIndex
  ) {
    const replacementIndex = indexes.findIndex(
      (index) => index !== excludeIndex
    );

    if (replacementIndex > 0) {
      [indexes[0], indexes[replacementIndex]] = [
        indexes[replacementIndex],
        indexes[0],
      ];
    }
  }

  return indexes;
}

function extendQueue(
  existingQueue: number[],
  minimumLength: number
): number[] {
  const updatedQueue = [...existingQueue];

  if (songs.length === 0) return updatedQueue;

  while (updatedQueue.length < minimumLength) {
    const lastSong =
      updatedQueue.length > 0
        ? updatedQueue[updatedQueue.length - 1]
        : undefined;

    updatedQueue.push(...shuffleSongs(lastSong));
  }

  return updatedQueue;
}

export default function RadioPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);

  const [queue, setQueue] = useState<number[]>([]);
  const [position, setPosition] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    setQueue(extendQueue([], 8));
  }, []);

  const currentIndex = queue[position];
  const currentSong =
    currentIndex !== undefined ? songs[currentIndex] : undefined;

  const upcomingIndexes = queue.slice(position + 1, position + 4);

  useEffect(() => {
    if (queue.length === 0) return;

    if (queue.length - position < 5) {
      setQueue((previousQueue) =>
        extendQueue(previousQueue, position + 8)
      );
    }
  }, [queue, position]);

  const playSong = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    try {
      await audio.play();
      setIsPlaying(true);
    } catch (error) {
      console.error("Unable to play song:", error);
      setIsPlaying(false);
    }
  };

  const pauseSong = () => {
    audioRef.current?.pause();
    setIsPlaying(false);
  };

  const nextSong = () => {
    if (queue.length === 0) return;
    setPosition((previousPosition) => previousPosition + 1);
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;

    audio.load();

    if (isPlaying) {
      audio.play().catch((error) => {
        console.error("Automatic playback failed:", error);
      });
    }
  }, [currentSong?.src]);

  if (!currentSong) {
    return (
      <div className="rounded-xl bg-gray-950 p-8 text-center text-white">
        Loading LOCAL MUSIC RADIO...
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-xl rounded-2xl bg-gray-950 p-6 text-white shadow-xl">

      {/* STATION HEADER */}
      <div className="mb-6 text-center">
        <p className="text-sm font-bold text-red-500">
          🔴 LOCAL MUSIC RADIO
        </p>
        <h2 className="mt-2 text-2xl font-bold">
          MONROE LIVE RADIO
        </h2>
        <p className="mt-2 text-sm text-gray-400">
          Monroe, Louisiana
        </p>
      </div>

      {/* NOW PLAYING */}
      <div className="rounded-xl bg-gray-900 p-6 text-center">
        <p className="mb-4 text-sm font-bold tracking-widest text-red-500">
          NOW PLAYING
        </p>

        <div className="mx-auto mb-5 flex w-full max-w-sm items-center justify-center rounded-xl bg-gray-800 p-3">
  <Image
    src={currentSong.artwork}
    alt={`${currentSong.title} album artwork`}
    width={600}
    height={600}
    className="h-auto w-full rounded-lg object-contain"
    unoptimized
  />
</div>

        <h3 className="text-2xl font-bold">
          {currentSong.title}
        </h3>
        <p className="mt-2 text-gray-400">
          {currentSong.artist}
        </p>

        <audio
          ref={audioRef}
          src={currentSong.src}
          controls
          onEnded={nextSong}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          className="mt-6 w-full"
        />
      </div>

      {/* PLAYER CONTROLS */}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={playSong}
          className="rounded-lg bg-red-600 px-5 py-3 font-bold hover:bg-red-700"
        >
          ▶ PLAY
        </button>

        <button
          type="button"
          onClick={pauseSong}
          className="rounded-lg bg-gray-700 px-5 py-3 font-bold hover:bg-gray-600"
        >
          ⏸ PAUSE
        </button>

        <button
          type="button"
          onClick={nextSong}
          className="rounded-lg bg-red-600 px-5 py-3 font-bold hover:bg-red-700"
        >
          ⏭ NEXT
        </button>
      </div>

      {/* SONGS UP NEXT */}
      <div className="mt-8 rounded-xl bg-gray-900 p-6">
        <h3 className="mb-5 text-xl font-bold text-red-500">
          ⏭ SONGS UP NEXT
        </h3>

        <div className="space-y-3">
          {upcomingIndexes.map((songIndex, index) => {
            const song = songs[songIndex];

            return (
              <div
                key={`${position}-${index}`}
                className="flex items-center gap-4 rounded-lg bg-gray-800 p-3"
              >
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg">
                  <Image
                    src={song.artwork}
                    alt={`${song.title} album artwork`}
                    fill
                    sizes="56px"
                    className="object-contain"
                  />
                </div>

                <div>
                  <p className="font-semibold">
                    {index + 1}. {song.title}
                  </p>
                  <p className="text-sm text-gray-400">
                    {song.artist}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* FOOTER */}
      <div className="mt-6 text-center">
        <p className="text-xs text-gray-500">
          LOCAL MUSIC RADIO
        </p>
        <p className="text-xs text-gray-600">
          Your Music. Your Artists. Your Station.
        </p>
      </div>
    </div>
  );
}