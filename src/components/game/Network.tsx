import { useContext, useEffect, useRef } from "react";
import { useToast } from "@chakra-ui/react";
import { AppContext } from "../../context/appContext"
import { AUTH_SESSION_SYNC_EVENT } from "../../context/authContext";
import {
    ensureBundledPlayableMapsSeeded,
    getPlayableMapsCacheVersion,
    loadPlayableMapsCache,
    persistPlayableMapsSyncPayload,
    sanitizePlayableMapsSnapshot,
    sanitizePlayableMapsSyncPayload,
} from "./playableMapRuntime";
import { getBackendBaseUrl } from "./backendConfig";
import { applyNpcSteps, applyNpcSync, applyNpcTurn } from "./npcActors";
import {
    applyFollowerSteps,
    applyFollowerSync,
    applyFollowerUpdate,
    applyFollowerRemove,
    applyFollowerEmote
} from "./followerActors";
import { applyHouseFurnitureUpdate, applyHouseSync } from "./houses";
import { applyPetSync, applyPetUpdate } from "./housePets";
import {
    applyBallSync,
    applyBallSpawn,
    applyBallStep,
    applyBallDeflate
} from "./beachBalls";
import { applyBerrySync, applyBerryUpdate } from "./berryPlots";
import { isBattleUiHeld } from "../ux/game/battle/battleUiHold";
import { localizeServerMessage } from "../../i18n/serverMessages";
import { getActiveLanguage, translate } from "../../i18n";

const AUTH_TOKEN_STORAGE_KEY = "client-poke.io.auth.token";

function getStoredAuthToken() {
    if (typeof window === "undefined") {
        return null;
    }

    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
}

const Network = () => {
    const toast = useToast();
    const {
        socket,
        addPlayer,
        removePlayer,
        addProjectil,
        removeProjectil,
        addObject,
        addGroundItem,
        removeGroundItem,
        setMyPlayer,
        playableMapsState,
        setPlayableMapsState,
        setBattle,
        appendBattleEvents,
        clearBattle,
        addBattlePrompt,
        removeBattlePrompt,
        setEventState,
        setPlayerSurfing,
    } = useContext(AppContext);
    const setEventStateRef = useRef(setEventState);
    setEventStateRef.current = setEventState;
    const setPlayerSurfingRef = useRef(setPlayerSurfing);
    setPlayerSurfingRef.current = setPlayerSurfing;
    const addPlayerRef = useRef(addPlayer);
    const removePlayerRef = useRef(removePlayer);
    const addProjectilRef = useRef(addProjectil);
    const removeProjectilRef = useRef(removeProjectil);
    const addObjectRef = useRef(addObject);
    const addGroundItemRef = useRef(addGroundItem);
    const removeGroundItemRef = useRef(removeGroundItem);
    const setMyPlayerRef = useRef(setMyPlayer);
    const playableMapsStateRef = useRef(playableMapsState);
    const setPlayableMapsStateRef = useRef(setPlayableMapsState);
    const setBattleRef = useRef(setBattle);
    const appendBattleEventsRef = useRef(appendBattleEvents);
    const clearBattleRef = useRef(clearBattle);
    const addBattlePromptRef = useRef(addBattlePrompt);
    const removeBattlePromptRef = useRef(removeBattlePrompt);
    const battleClearTimerRef = useRef<number | null>(null);
    const latestBattleRef = useRef<{ id: string | null; status: string | null } | null>(null);

    useEffect(() => {
        addPlayerRef.current = addPlayer;
        removePlayerRef.current = removePlayer;
        addProjectilRef.current = addProjectil;
        removeProjectilRef.current = removeProjectil;
        addObjectRef.current = addObject;
        addGroundItemRef.current = addGroundItem;
        removeGroundItemRef.current = removeGroundItem;
        setMyPlayerRef.current = setMyPlayer;
        playableMapsStateRef.current = playableMapsState;
        setPlayableMapsStateRef.current = setPlayableMapsState;
        setBattleRef.current = setBattle;
        appendBattleEventsRef.current = appendBattleEvents;
        clearBattleRef.current = clearBattle;
        addBattlePromptRef.current = addBattlePrompt;
        removeBattlePromptRef.current = removeBattlePrompt;
    }, [
        addPlayer,
        removePlayer,
        addProjectil,
        removeProjectil,
        addObject,
        addGroundItem,
        removeGroundItem,
        setMyPlayer,
        playableMapsState,
        setPlayableMapsState,
        setBattle,
        appendBattleEvents,
        clearBattle,
        addBattlePrompt,
        removeBattlePrompt,
    ]);

    const mapsFetchTimerRef = useRef<number | null>(null);
    const mapsFetchAttemptRef = useRef(0);

    useEffect(() => {
        // The maps payload is far too large for the websocket (streaming it
        // there queues heartbeats behind the transfer and drops the
        // connection) and for localStorage. It ONLY travels over plain HTTP,
        // where the browser cache + ETag make repeat loads cheap; the server
        // answers the socket sync with a tiny version stub and we keep
        // retrying this endpoint (with backoff) until it delivers.
        const fetchPlayableMapsOverHttp = async () => {
            try {
                const response = await fetch(`${getBackendBaseUrl()}/playable-maps.json`);

                if (!response.ok) {
                    return false;
                }

                const payload = sanitizePlayableMapsSyncPayload(await response.json());

                if (!payload) {
                    return false;
                }

                setPlayableMapsStateRef.current(payload.state);
                persistPlayableMapsSyncPayload(payload);
                return true;
            } catch {
                return false;
            }
        };

        const joinGame = async () => {
            const token = getStoredAuthToken();

            // Native app builds ship the maps payload inside the app; seed it
            // before negotiating versions so nothing has to be downloaded.
            // (The IndexedDB copy from a previous session was restored by
            // App.tsx before this component mounted.)
            await ensureBundledPlayableMapsSeeded();

            if (getPlayableMapsCacheVersion() === null) {
                await fetchPlayableMapsOverHttp();
            }

            // Push the cached payload into the game state. The app context
            // initializes from storage BEFORE the async seeding/fetch above
            // completes, and when the server then answers the sync below with
            // a version match it sends no state — without this the map would
            // stay empty even though the payload sits in the cache.
            const cachedPayload = loadPlayableMapsCache();
            if (cachedPayload) {
                setPlayableMapsStateRef.current(cachedPayload.state);
            }

            // The server always answers with a tiny version payload; when it
            // announces a newer version the handler below refetches the HTTP
            // endpoint until it succeeds.
            socket.emit("playableMaps:sync", {
                version: getPlayableMapsCacheVersion()
            });
            socket.emit("addPlayer", token ? { token } : undefined);
        };

        const handleAddPlayer = (data:any) => {
            addPlayerRef.current(data)
        };

        const handleRemovePlayer = (data:any) => {
            removePlayerRef.current(data)
        };

        const handleShotProjectil = (data:any) => {
            addProjectilRef.current(data)
        };

        const handleExplodeProjectil = (data:any) => {
            removeProjectilRef.current(data)
        };

        const handleAddObject = (data:any) => {
            addObjectRef.current(data)
        };

        const handleGroundItemDropped = (data:any) => {
            addGroundItemRef.current(data);
        };

        const handleGroundItemPickedUp = (data:any) => {
            if (typeof data?.groundItemId === "string") {
                removeGroundItemRef.current(data.groundItemId);
            }
        };

        const handleMyPlayer = (data:any) => {
            if (typeof data?.playerId === "string" && data.playerId.length > 0) {
                setMyPlayerRef.current(data.playerId)
            }
        };

        const handlePlayableMapsState = (data:any) => {
            const payload = sanitizePlayableMapsSyncPayload(data);

            if (payload) {
                setPlayableMapsStateRef.current(payload.state);
                persistPlayableMapsSyncPayload(payload);
                return;
            }

            setPlayableMapsStateRef.current(sanitizePlayableMapsSnapshot(data))
        };

        const handlePlayableMapsVersion = async (data:any) => {
            if (data?.hasState !== true || typeof data.version !== "number") {
                return;
            }

            if (data.version === getPlayableMapsCacheVersion()) {
                mapsFetchAttemptRef.current = 0;
                return;
            }

            // The server never streams the full state over the socket
            // anymore; keep hitting the HTTP endpoint (exponential backoff,
            // capped at 30s) until it hands us a payload. Holding a stale
            // cached version in the meantime is fine — the map stays playable.
            if (await fetchPlayableMapsOverHttp()) {
                mapsFetchAttemptRef.current = 0;
                return;
            }

            if (mapsFetchTimerRef.current !== null) {
                return; // a retry is already scheduled
            }

            const delay = Math.min(1000 * 2 ** mapsFetchAttemptRef.current, 30000);
            mapsFetchAttemptRef.current += 1;
            mapsFetchTimerRef.current = window.setTimeout(() => {
                mapsFetchTimerRef.current = null;
                void handlePlayableMapsVersion(data);
            }, delay);
        };

        // All deferred battle clears go through the single tracked timer and
        // re-check the latest battle before wiping it, so a stale "ended"
        // timer from a previous battle can never erase a battle that started
        // in the meantime (which left the player stuck with no battle view).
        const scheduleBattleClear = (battleId: string | null, delayMs = 12000) => {
            if (battleClearTimerRef.current !== null) {
                window.clearTimeout(battleClearTimerRef.current);
            }

            battleClearTimerRef.current = window.setTimeout(() => {
                battleClearTimerRef.current = null;

                const latest = latestBattleRef.current;
                if (latest && latest.status === "active") {
                    return;
                }
                if (battleId && latest && latest.id && latest.id !== battleId) {
                    return;
                }

                // The battle scene still needs the player's input (a
                // move-learn prompt, or events still playing back) — never
                // close it under them; check again shortly instead.
                if (isBattleUiHeld()) {
                    scheduleBattleClear(battleId, 3000);
                    return;
                }

                clearBattleRef.current();
            }, delayMs);
        };

        const handleBattleState = (data:any) => {
            if (battleClearTimerRef.current !== null) {
                window.clearTimeout(battleClearTimerRef.current);
                battleClearTimerRef.current = null;
            }

            latestBattleRef.current = data
                ? { id: data.id ?? null, status: data.status ?? null }
                : null;
            setBattleRef.current(data);

            if (data?.status === "ended") {
                scheduleBattleClear(data.id ?? null);
            }
        };

        const handleBattleEvents = (data:any) => {
            if (Array.isArray(data?.events)) {
                appendBattleEventsRef.current(data.events);
            }
        };

        const handleBattleEnded = (data:any) => {
            const latest = latestBattleRef.current;
            const endedBattleId = typeof data?.battleId === "string" ? data.battleId : null;

            // Stale end notice for a battle we already replaced — ignore it.
            if (endedBattleId && latest && latest.id && latest.id !== endedBattleId) {
                return;
            }

            scheduleBattleClear(endedBattleId);
        };

        const handleBattleError = (data:any) => {
            toast({
                title: data?.message ? localizeServerMessage(data.message) : translate("battle.actionFailed", getActiveLanguage()),
                status: "warning",
                duration: 3000,
                isClosable: true,
                position: "top"
            });
        };

        const handleChallengeReceived = (data:any) => {
            addBattlePromptRef.current({
                id: data.challengeId,
                type: "battle",
                fromPlayerId: data.fromPlayerId,
                fromUsername: data.fromUsername
            });
        };

        const handleTradeReceived = (data:any) => {
            addBattlePromptRef.current({
                id: data.requestId,
                type: "trade",
                fromPlayerId: data.fromPlayerId,
                fromUsername: data.fromUsername
            });
        };

        const handleChallengeClosed = (data:any) => {
            if (data?.challengeId) {
                removeBattlePromptRef.current(data.challengeId);
            }
        };

        const handleTradeClosed = (data:any) => {
            if (data?.requestId) {
                removeBattlePromptRef.current(data.requestId);
            }
        };

        const handleTradeAccepted = () => {
            toast({
                title: "Trade accepted.",
                description: "The trading interface will be added later.",
                status: "info",
                duration: 3000,
                isClosable: true,
                position: "top"
            });
        };

        const handleAuthSession = (data:any) => {
            window.dispatchEvent(new CustomEvent(AUTH_SESSION_SYNC_EVENT, { detail: data }));
        };

        // Keep the shared player records' traversal mode fresh so world logic
        // (e.g. PlayerBoundaryGuard's water passability) stays correct.
        const handleSurfState = (data:any) => {
            if (data?.playerId) {
                setPlayerSurfingRef.current({ playerId: data.playerId, surfing: data.surfing === true });
            }
        };

        // Walking NPCs are server-authoritative: these three feed the live
        // position store the map sprites interpolate from, so every player on
        // a map sees the same NPC on the same tile.
        const handleNpcSteps = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyNpcSteps(data.mapId, data.steps ?? []);
            }
        };

        const handleNpcSync = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyNpcSync(data.mapId, data.npcs ?? []);
            }
        };

        const handleNpcTurn = (data:any) => {
            if (typeof data?.mapId === "string" && typeof data?.id === "string") {
                applyNpcTurn(data.mapId, data.id, data.facing);
            }
        };

        // Follower venomons (party leaders trailing their trainers) and
        // /pelota beach balls — same server-authoritative pattern as NPCs.
        const handleFollowerSteps = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyFollowerSteps(data.mapId, data.steps ?? []);
            }
        };

        const handleFollowerSync = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyFollowerSync(data.mapId, data.followers ?? []);
            }
        };

        const handleFollowerUpdate = (data:any) => {
            if (typeof data?.mapId === "string" && data?.follower) {
                applyFollowerUpdate(data.mapId, data.follower);
            }
        };

        const handleFollowerRemove = (data:any) => {
            if (typeof data?.mapId === "string" && typeof data?.ownerId === "string") {
                applyFollowerRemove(data.mapId, data.ownerId);
            }
        };

        const handleHouseSync = (data:any) => {
            if (data?.house) {
                applyHouseSync(data.house);
            }
        };

        const handleHouseFurnitureUpdate = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyHouseFurnitureUpdate(data.mapId, data.placed ?? null, data.removedId ?? null);
            }
        };

        // House pets: identity/moods + floor things (eggs, messes) and emotes.
        const handlePetSync = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyPetSync(data.mapId, data.pets ?? [], data.ground ?? []);
            }
        };
        const handlePetUpdate = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyPetUpdate(data.mapId, data);
            }
        };
        const handlePetEmote = (data:any) => {
            if (typeof data?.mapId === "string" && typeof data?.ownerId === "string") {
                applyFollowerEmote(data.mapId, data.ownerId, data.emoji, data.ms);
            }
        };

        const handleBallSync = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyBallSync(data.mapId, data.balls ?? []);
            }
        };

        const handleBallSpawn = (data:any) => {
            if (typeof data?.mapId === "string" && data?.ball) {
                applyBallSpawn(data.mapId, data.ball);
            }
        };

        const handleBallStep = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyBallStep(data.mapId, data);
            }
        };

        const handleBallDeflate = (data:any) => {
            if (typeof data?.mapId === "string" && typeof data?.id === "string") {
                applyBallDeflate(data.mapId, data.id);
            }
        };

        // Global berry plots: full roster on map arrival, single-plot deltas
        // when anybody plants / harvests / clears.
        const handleBerrySync = (data:any) => {
            if (typeof data?.mapId === "string") {
                applyBerrySync(data.mapId, data.t, data.plots ?? []);
            }
        };

        const handleBerryUpdate = (data:any) => {
            if (typeof data?.mapId === "string" && data?.plot) {
                applyBerryUpdate(data.mapId, data.t, data.plot);
            }
        };

        // A field skill (Surf/Dive/Strength/Waterfall) was rejected — surface
        // the server's specific reason instead of failing silently.
        const handleFieldSkillError = (data:any) => {
            if (!data?.message) {
                return;
            }
            toast({
                title: localizeServerMessage(data.message),
                status: "warning",
                duration: 3000,
                isClosable: true,
                position: "top"
            });
        };

        if (socket.connected) {
            joinGame();
        }

        socket.on("connect", joinGame)
        socket.on("addPlayer", handleAddPlayer)
        socket.on("myPlayer", handleMyPlayer)
        socket.on("removePlayer", handleRemovePlayer)
        socket.on("shotProjectil", handleShotProjectil)
        socket.on("explodeProjectil", handleExplodeProjectil)
        socket.on("addObject", handleAddObject)
        socket.on("world:item-dropped", handleGroundItemDropped)
        socket.on("world:item-picked-up", handleGroundItemPickedUp)
        socket.on("playableMaps:state", handlePlayableMapsState)
        socket.on("playableMaps:version", handlePlayableMapsVersion)
        socket.on("event:state", (data:any) => {
            if (data && typeof data === "object") {
                setEventStateRef.current({
                    switches: data.switches ?? {},
                    variables: data.variables ?? {},
                    selfSwitches: data.selfSwitches ?? {},
                    // Session temp switches + server clock for script-switch
                    // page conditions (day/night NPCs, door templates).
                    tempSwitches: data.tempSwitches ?? {},
                    env: data.env ?? undefined,
                })
            }
        })
        socket.on("battle:state", handleBattleState)
        socket.on("battle:events", handleBattleEvents)
        socket.on("battle:ended", handleBattleEnded)
        socket.on("battle:error", handleBattleError)
        socket.on("battle:challenge-received", handleChallengeReceived)
        socket.on("battle:challenge-declined", handleChallengeClosed)
        socket.on("battle:challenge-expired", handleChallengeClosed)
        socket.on("battle:trade-request-received", handleTradeReceived)
        socket.on("battle:trade-accepted", handleTradeAccepted)
        socket.on("battle:trade-declined", handleTradeClosed)
        socket.on("battle:trade-expired", handleTradeClosed)
        socket.on("auth:session", handleAuthSession)
        socket.on("player:field-skill-error", handleFieldSkillError)
        socket.on("player:surf-state", handleSurfState)
        socket.on("npc:steps", handleNpcSteps)
        socket.on("npc:sync", handleNpcSync)
        socket.on("npc:turn", handleNpcTurn)
        socket.on("follower:steps", handleFollowerSteps)
        socket.on("follower:sync", handleFollowerSync)
        socket.on("follower:update", handleFollowerUpdate)
        socket.on("follower:remove", handleFollowerRemove)
        socket.on("ball:sync", handleBallSync)
        socket.on("ball:spawn", handleBallSpawn)
        socket.on("ball:step", handleBallStep)
        socket.on("ball:deflate", handleBallDeflate)
        socket.on("berry:sync", handleBerrySync)
        socket.on("berry:update", handleBerryUpdate)
        socket.on("house:sync", handleHouseSync)
        socket.on("house:furniture-update", handleHouseFurnitureUpdate)
        socket.on("pet:sync", handlePetSync)
        socket.on("pet:update", handlePetUpdate)
        socket.on("pet:emote", handlePetEmote)

        return () => {
            socket.off("connect", joinGame)
            socket.off("addPlayer", handleAddPlayer)
            socket.off("myPlayer", handleMyPlayer)
            socket.off("removePlayer", handleRemovePlayer)
            socket.off("shotProjectil", handleShotProjectil)
            socket.off("explodeProjectil", handleExplodeProjectil)
            socket.off("addObject", handleAddObject)
            socket.off("world:item-dropped", handleGroundItemDropped)
            socket.off("world:item-picked-up", handleGroundItemPickedUp)
            socket.off("playableMaps:state", handlePlayableMapsState)
            socket.off("playableMaps:version", handlePlayableMapsVersion)
            socket.off("battle:state", handleBattleState)
            socket.off("battle:events", handleBattleEvents)
            socket.off("battle:ended", handleBattleEnded)
            socket.off("battle:error", handleBattleError)
            socket.off("battle:challenge-received", handleChallengeReceived)
            socket.off("battle:challenge-declined", handleChallengeClosed)
            socket.off("battle:challenge-expired", handleChallengeClosed)
            socket.off("battle:trade-request-received", handleTradeReceived)
            socket.off("battle:trade-accepted", handleTradeAccepted)
            socket.off("battle:trade-declined", handleTradeClosed)
            socket.off("battle:trade-expired", handleTradeClosed)
            socket.off("auth:session", handleAuthSession)
            socket.off("player:field-skill-error", handleFieldSkillError)
            socket.off("player:surf-state", handleSurfState)
            socket.off("npc:steps", handleNpcSteps)
            socket.off("npc:sync", handleNpcSync)
            socket.off("npc:turn", handleNpcTurn)
            socket.off("follower:steps", handleFollowerSteps)
            socket.off("follower:sync", handleFollowerSync)
            socket.off("follower:update", handleFollowerUpdate)
            socket.off("follower:remove", handleFollowerRemove)
            socket.off("ball:sync", handleBallSync)
            socket.off("ball:spawn", handleBallSpawn)
            socket.off("ball:step", handleBallStep)
            socket.off("ball:deflate", handleBallDeflate)
            socket.off("house:sync", handleHouseSync)
            socket.off("house:furniture-update", handleHouseFurnitureUpdate)
            socket.off("pet:sync", handlePetSync)
            socket.off("pet:update", handlePetUpdate)
            socket.off("pet:emote", handlePetEmote)
            socket.off("berry:sync", handleBerrySync)
            socket.off("berry:update", handleBerryUpdate)
            if (battleClearTimerRef.current !== null) {
                window.clearTimeout(battleClearTimerRef.current);
                battleClearTimerRef.current = null;
            }
            if (mapsFetchTimerRef.current !== null) {
                window.clearTimeout(mapsFetchTimerRef.current);
                mapsFetchTimerRef.current = null;
            }
        }
    }, [socket, toast])


    return (<></>)
}

export default Network;
