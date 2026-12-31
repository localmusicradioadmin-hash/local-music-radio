"use client";

import { useEffect } from "react";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  onValue,
  onDisconnect,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
} from "firebase/database";

import { auth, realtimeDb } from "../lib/firebase";

export default function ListenerPresence() {
  useEffect(() => {
    let stopConnectionListener: (() => void) | null = null;
    let cleanupConnection: (() => void) | null = null;
    let generation = 0;

    const stopAuthListener = onAuthStateChanged(
      auth,
      (user) => {
        generation += 1;

        const currentGeneration = generation;

        if (stopConnectionListener) {
          stopConnectionListener();
          stopConnectionListener = null;
        }

        if (cleanupConnection) {
          cleanupConnection();
          cleanupConnection = null;
        }

        if (!user) return;

        const connectedRef = ref(
          realtimeDb,
          ".info/connected"
        );

        stopConnectionListener = onValue(
          connectedRef,
          async (snapshot) => {
            if (snapshot.val() !== true) {
              return;
            }

            if (
              currentGeneration !== generation
            ) {
              return;
            }

            const connectionsRef = ref(
              realtimeDb,
              `presence/${user.uid}`
            );

            const connectionRef = push(
              connectionsRef
            );

            try {
              // Register automatic cleanup first.
              await onDisconnect(
                connectionRef
              ).remove();

              if (
                currentGeneration !== generation
              ) {
                await remove(connectionRef);
                return;
              }

              await set(connectionRef, {
                connectedAt: serverTimestamp(),
              });

              cleanupConnection = () => {
                void remove(connectionRef);
              };
            } catch (error) {
              console.error(
                "Listener presence failed:",
                error
              );
            }
          },
          (error) => {
            console.error(
              "Connection monitoring failed:",
              error
            );
          }
        );
      }
    );

    return () => {
      generation += 1;

      stopAuthListener();

      if (stopConnectionListener) {
        stopConnectionListener();
      }

      if (cleanupConnection) {
        cleanupConnection();
      }
    };
  }, []);

  return null;
}