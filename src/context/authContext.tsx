import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@chakra-ui/react';
import { io, type Socket } from 'socket.io-client';
import { getPlatform } from '../platform';
import { localizeServerMessage } from '../i18n/serverMessages';

export type RolePermission =
  | 'game.access'
  | 'designer.access'
  | 'moderator.access'
  | 'admin.access'

export type UserRole =
  | 'admin'
  | 'designer'
  | 'moderator'
  | 'user'

/** One character owned by the account (mirror of the server's summary). */
export type CharacterSummary = {
  characterId: number
  characterName: string
  characterSkinId: string
  trainerGender: string
  badges: number[]
  money: number
  partyCount: number
  lastMapId: string | null
  createdAt: string
  lastPlayedAt: string
  /** Set when soft-deleted (restorable for a grace period). */
  deletedAt: string | null
}

/** One per-character deposit in the account's shared PC money box. */
export type SharedMoneyDeposit = {
  accountId: number
  ownerCharacterId: number
  ownerCharacterName: string
  amount: number
  depositedByCharacterId: number
  depositedAt: string
  updatedAt: string
}

export type AuthUser = {
  id: number
  name: string
  username: string
  /** Account identity: `accountId` = `id`, `accountName` = `username`. */
  accountId: number
  accountName: string
  /** Active character: gameplay fields on this payload describe it. */
  characterId: number
  characterName: string
  characters: CharacterSummary[]
  sharedMoneyDeposits: SharedMoneyDeposit[]
  email: string
  emailVerified: boolean
  profileImage: string
  description: string
  trainerGender: string
  characterSkinId: string
  money: number
  /** 0-based gym badge indices earned (see the gym Trainer Card). */
  badges: number[]
  /** Map ids of fly-able towns the player has entered (gates Volar/Fly). */
  visitedTowns?: string[]
  /** Palette key chosen for the Trainer Card background. */
  trainerCardColor: string
  /** Whether the party leader walks behind the player on the map. */
  followerEnabled?: boolean
  /** Remaining repellent (Baygon) steps; 0/absent = no repellent active. */
  repelSteps?: number
  inventory: InventoryItem[]
  pokemonParty: PokemonSummary[]
  pokemonStorage: PokemonStorageBox[]
  itemStorage: ItemStorageBox[]
  /** Money stored in the PC bank, separate from the wallet (`money`). */
  pcMoney: number
  battleHistory: BattleHistoryEntry[]
  role: UserRole
  permissions: RolePermission[]
}

export const hasPermission = (
  user: AuthUser | null | undefined,
  permission: RolePermission
) => Boolean(user?.permissions.includes(permission));

export const getDefaultAuthorizedPath = (user: AuthUser | null | undefined) => {
  if (hasPermission(user, 'admin.access')) {
    return '/admin';
  }

  if (hasPermission(user, 'designer.access')) {
    return '/designer';
  }

  if (hasPermission(user, 'moderator.access')) {
    return '/moderator';
  }

  return '/';
};

export type InventoryItem = {
  id: string
  name: string
  category: 'usable' | 'berries' | 'moves' | 'quest' | 'furniture'
  quantity: number
  description: string
  /** Boxed stacks only: the character that owns this stored asset. */
  ownerCharacterId?: number
  storedByCharacterId?: number
  storedAt?: string
}

export type PokemonSummary = {
  id: string
  sourcePokemonId?: string
  name: string
  nickname?: string
  /** ♂ / ♀ / genderless — persisted per individual by the server. */
  gender?: 'male' | 'female' | 'genderless'
  level: number
  types: string[]
  hp: number
  maxHp: number
  moves: string[]
  movePp?: Record<string, number>
  experience: number
  experienceCurve: 'fast' | 'medium' | 'slow'
  nextLevelExperience: number
  /** Equipment slots: heldItem* = bonus (passive equip), battleItem* = the
   * consumable used automatically in battle, appearanceItem* = form/shiny
   * item baked into the sprites the server sends. */
  heldItemId?: string
  heldItemName?: string
  battleItemId?: string
  battleItemName?: string
  appearanceItemId?: string
  appearanceItemName?: string
  /** Level-up moves offered in battle but never answered (the prompt was
   * missed, e.g. the battle UI closed) — learnable later from the stats window. */
  pendingMoveLearns?: string[]
  /** True while this party member is an unhatched egg ("Huevo"): it is hidden
   * as an egg in the UI and cannot battle or be targeted by items until it
   * hatches after the player walks `eggStepsToHatch` more tiles. */
  isEgg?: boolean
  eggStepsToHatch?: number
  /** Boxed venomon only: the character that owns this stored asset. */
  ownerCharacterId?: number
  storedByCharacterId?: number
  storedAt?: string
  statBonuses?: {
    hp: number
    attack: number
    defense: number
    specialAttack: number
    specialDefense: number
    speed: number
  }
}

/** Cosmetic per-box styling the player can customize at the PC. */
export type StorageBoxStyle = {
  bgColor?: string
  bgImage?: string
  borderColor?: string
}

/**
 * One PC venomon storage box (up to 15). The server always sends at least one
 * box; a new box is created on overflow or when the player adds one.
 */
export type PokemonStorageBox = StorageBoxStyle & {
  id: string
  name: string
  capacity: number
  pokemon: PokemonSummary[]
}

/** One PC item storage box (up to 15), holding inventory stacks. */
export type ItemStorageBox = StorageBoxStyle & {
  id: string
  name: string
  capacity: number
  items: InventoryItem[]
}

export type BattleHistoryEntry = {
  id: string
  battleId: string
  kind: 'wild' | 'trainer'
  opponentName: string
  winnerName: string | null
  loserName: string | null
  result: string
  startedAt: string
  endedAt: string
  log: string[]
}

type AuthSessionPayload = {
  authenticated: boolean
  user: AuthUser | null
  token?: string
}

export const AUTH_SESSION_SYNC_EVENT = 'client-poke.io.auth-session';

type AuthMessagePayload = {
  message: string
}

type LoginPayload = {
  username: string
  password: string
}

type RegisterPayload = {
  name: string
  username: string
  email: string
  password: string
}

type ResetPasswordPayload = {
  token: string
  password: string
}

type RecoverPasswordPayload = {
  identifier: string
}

type RecoverUsernamePayload = {
  email: string
}

type VerifyEmailPayload = {
  token: string
}

type ChangePasswordPayload = {
  currentPassword: string
  newPassword: string
}

type UpdateProfilePayload = {
  profileImage?: string
  description?: string
  characterSkinId?: string
  trainerCardColor?: string
}

type ChooseStarterPayload = {
  pokemonId: string
  nickname: string
}

/** `character:list-data` payload (mirror of the server contract). */
type CharacterListPayload = {
  characters: CharacterSummary[]
  activeCharacterId: number
  maxCharacters: number
}

type CharacterChangedPayload = {
  action: 'created' | 'selected' | 'deleted' | 'restored'
  characterId: number
}

type AuthContextValue = {
  socket: Socket | null
  authReady: boolean
  authenticated: boolean
  user: AuthUser | null
  token: string | null
  errorMessage: string | null
  infoMessage: string | null
  hasPermission: (permission: RolePermission) => boolean
  clearMessages: () => void
  login: (payload: LoginPayload) => void
  register: (payload: RegisterPayload) => void
  recoverPassword: (payload: RecoverPasswordPayload) => void
  resetPassword: (payload: ResetPasswordPayload) => void
  recoverUsername: (payload: RecoverUsernamePayload) => void
  verifyEmail: (payload: VerifyEmailPayload) => void
  changePassword: (payload: ChangePasswordPayload) => void
  requestAccountDeletion: () => void
  confirmAccountDeletion: (payload: { code: string }) => void
  updateProfile: (payload: UpdateProfilePayload) => void
  setCharacterSkin: (payload: { characterSkinId: string }) => void
  chooseStarter: (payload: ChooseStarterPayload) => void
  namePokemon: (payload: { pokemonId: string; nickname: string }) => void
  useInventoryItem: (payload: { itemId: string; targetPokemonId?: string; targetMoveName?: string }) => void
  teachInventoryMove: (payload: { itemId: string; targetPokemonId: string; replaceMoveName?: string }) => void
  throwAwayInventoryItem: (payload: { itemId: string; quantity: number }) => void
  holdInventoryItem: (payload: {
    pokemonId: string
    itemId: string
    slot?: 'bonus' | 'battle' | 'appearance'
  }) => void
  takeHeldItem: (payload: { pokemonId: string; slot?: 'bonus' | 'battle' | 'appearance' }) => void
  reorderPokemonParty: (payload: { order: string[] }) => void
  /** Toggles the follower venomon (party leader walking behind the player). */
  setFollowerEnabled: (payload: { enabled: boolean }) => void
  /** Leaves a party venomon living in the house the player stands in (pets). */
  leavePetInHouse: (payload: { pokemonId: string }) => void
  learnPokemonMove: (payload: { pokemonId: string; moveName: string; replaceMoveName?: string }) => void
  forgetPokemonMove: (payload: { pokemonId: string; moveName: string }) => void
  depositPokemonToBox: (payload: { pokemonIds: string[]; boxId?: string }) => void
  withdrawPokemonFromBox: (payload: { pokemonIds: string[]; boxId: string }) => void
  movePokemonToBox: (payload: { pokemonIds: string[]; toBoxId: string }) => void
  releasePokemonFromBox: (payload: { pokemonIds: string[] }) => void
  createPokemonBox: () => void
  stylePokemonBox: (payload: { boxId: string; name?: string; bgColor?: string; bgImage?: string; borderColor?: string }) => void
  depositItemToBox: (payload: { itemId: string; quantity: number; boxId?: string }) => void
  withdrawItemFromBox: (payload: { itemId: string; quantity: number; boxId: string }) => void
  moveItemToBox: (payload: { itemId: string; quantity: number; fromBoxId: string; toBoxId: string }) => void
  releaseItemFromBox: (payload: { itemId: string; quantity: number; boxId: string }) => void
  createItemBox: () => void
  styleItemBox: (payload: { boxId: string; name?: string; bgColor?: string; bgImage?: string; borderColor?: string }) => void
  depositPcMoney: (payload: { amount: number }) => void
  /** `ownerCharacterId` picks whose shared deposit to withdraw from; omit for
   * the active character's own (cross-character withdrawal is medal-gated,
   * server enforced). */
  withdrawPcMoney: (payload: { amount: number; ownerCharacterId?: number }) => void
  /** Latest `character:list-data` snapshot (null until requested). */
  characterList: CharacterListPayload | null
  listCharacters: () => void
  createCharacter: (payload: { name: string }) => void
  selectCharacter: (payload: { characterId: number }) => void
  deleteCharacter: (payload: { characterId: number }) => void
  restoreCharacter: (payload: { characterId: number }) => void
  healNpcParty: (payload: { npcPlacementId: string }) => void
  buyFromNpcStore: (payload: { npcPlacementId: string; itemId: string; quantity: number }) => void
  sellToNpcStore: (payload: { npcPlacementId: string; itemId: string; quantity: number }) => void
  requestEmailValidation: () => void
  logout: () => void
}

const AUTH_TOKEN_STORAGE_KEY = 'client-poke.io.auth.token';

const AuthContext = createContext<AuthContextValue | null>(null);

let sharedAuthSocket: Socket | null = null;
let sharedAuthSocketUrl: string | null = null;

const getStoredAuthToken = () => window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);

const persistAuthToken = (token: string) => {
  window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
};

const clearStoredAuthToken = () => {
  window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
};

const getSocketAuthToken = (socket: Socket) => {
  const socketAuth = socket.auth as { token?: string } | undefined;

  return typeof socketAuth?.token === 'string' ? socketAuth.token : null;
};

// Every handshake carries the runtime platform ("android" | "ios" |
// "electron" | "web") so the server knows native app builds ship the heavy
// shared payloads bundled and must not stream them over the socket.
const buildSocketAuth = (token: string | null) => (
  token ? { token, platform: getPlatform() } : { platform: getPlatform() }
);

const getSharedAuthSocket = (socketUrl: string) => {
  if (sharedAuthSocket && sharedAuthSocketUrl === socketUrl) {
    return sharedAuthSocket;
  }

  if (sharedAuthSocket) {
    sharedAuthSocket.removeAllListeners();
    sharedAuthSocket.disconnect();
  }

  sharedAuthSocket = io(socketUrl, {
    autoConnect: false,
    transports: ["websocket"]
  });
  sharedAuthSocketUrl = socketUrl;

  return sharedAuthSocket;
};

export const AuthProvider = (
  { children, socketUrl }: { children: ReactNode, socketUrl: string }
) => {
  const toast = useToast();
  const [authReady, setAuthReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredAuthToken());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [characterList, setCharacterList] = useState<CharacterListPayload | null>(null);
  const socketRef = useRef<Socket | null>(null);

  const clearMessages = useCallback(() => {
    setErrorMessage(null);
    setInfoMessage(null);
  }, []);

  const syncToken = useCallback((nextToken: string | null) => {
    const socket = socketRef.current;

    setToken(nextToken);

    if (nextToken) {
      persistAuthToken(nextToken);
    } else {
      clearStoredAuthToken();
    }

    if (!socket) {
      return;
    }

    const currentToken = getSocketAuthToken(socket);
    const shouldReconnect = currentToken !== nextToken;

    socket.auth = buildSocketAuth(nextToken);

    if (shouldReconnect && socket.connected) {
      socket.disconnect();
      socket.connect();
    }
  }, []);

  const ensureConnected = useCallback(() => {
    const socket = socketRef.current;

    if (!socket) {
      return;
    }

    const storedToken = getStoredAuthToken();
    socket.auth = buildSocketAuth(storedToken);

    if (!socket.connected) {
      socket.connect();
    }
  }, []);

  const emitAuthEvent = useCallback((
    eventName: string,
    payload?: Record<string, unknown>
  ) => {
    const socket = socketRef.current;

    clearMessages();
    ensureConnected();

    if (!socket) {
      return;
    }

    if (payload) {
      socket.emit(eventName, payload);
      return;
    }

    socket.emit(eventName);
  }, [clearMessages, ensureConnected]);

  const logout = useCallback(() => {
    clearMessages();
    setAuthenticated(false);
    setUser(null);
    setAuthReady(true);
    syncToken(null);

    toast({
      title: 'Logged out.',
      status: 'success',
      duration: 3000,
      isClosable: true,
      position: 'top'
    });
  }, [clearMessages, syncToken, toast]);

  useEffect(() => {
    const socket = getSharedAuthSocket(socketUrl);
    const storedToken = getStoredAuthToken();

    socketRef.current = socket;
    setAuthReady(false);
    setToken(storedToken);
    socket.auth = buildSocketAuth(storedToken);

    const handleConnect = () => {
      socket.emit('auth:session');
    };

    const handleSession = (payload: AuthSessionPayload) => {
      setAuthReady(true);
      setAuthenticated(payload.authenticated);
      setUser(payload.user);
      clearMessages();

      if (payload.authenticated) {
        const nextToken = payload.token ?? getStoredAuthToken();

        if (nextToken) {
          syncToken(nextToken);
        }

        return;
      }

      syncToken(null);
    };

    const handleInfo = ({ message: serverMessage }: AuthMessagePayload) => {
      const message = localizeServerMessage(serverMessage);
      setErrorMessage(null);
      setInfoMessage(message);
      toast({
        title: message,
        status: 'success',
        duration: 4000,
        isClosable: true,
        position: 'top'
      });
    };

    const handleError = ({ message: serverMessage }: AuthMessagePayload) => {
      const message = localizeServerMessage(serverMessage);
      setInfoMessage(null);
      setErrorMessage(message);
      toast({
        title: message,
        status: 'error',
        duration: 4000,
        isClosable: true,
        position: 'top'
      });
    };

    const handleAccountDeleted = ({ message: serverMessage }: AuthMessagePayload) => {
      const message = localizeServerMessage(serverMessage);
      setInfoMessage(null);
      setErrorMessage(null);
      setAuthReady(true);
      setAuthenticated(false);
      setUser(null);
      syncToken(null);
      toast({
        title: message,
        status: 'success',
        duration: 6000,
        isClosable: true,
        position: 'top'
      });
    };

    const handleCharacterList = (payload: CharacterListPayload) => {
      setCharacterList(payload);
    };

    const handleCharacterChanged = (payload: CharacterChangedPayload) => {
      if (payload?.action === 'selected') {
        // The server dropped this session's world entity; the game must fully
        // re-join as the newly selected character.
        window.location.reload();
      }
    };

    socket.on('connect', handleConnect);
    socket.on('auth:session', handleSession);
    socket.on('auth:info', handleInfo);
    socket.on('auth:error', handleError);
    socket.on('auth:account-deleted', handleAccountDeleted);
    socket.on('character:list-data', handleCharacterList);
    socket.on('character:changed', handleCharacterChanged);
    socket.on('character:error', handleError);

    if (!socket.connected) {
      socket.connect();
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('auth:session', handleSession);
      socket.off('auth:info', handleInfo);
      socket.off('auth:error', handleError);
      socket.off('auth:account-deleted', handleAccountDeleted);
      socket.off('character:list-data', handleCharacterList);
      socket.off('character:changed', handleCharacterChanged);
      socket.off('character:error', handleError);
      socket.disconnect();
    };
  }, [clearMessages, socketUrl, syncToken, toast]);

  useEffect(() => {
    const handleSessionSync = (event: Event) => {
      const payload = (event as CustomEvent<AuthSessionPayload>).detail;

      if (!payload || typeof payload.authenticated !== 'boolean') {
        return;
      }

      setAuthReady(true);
      setAuthenticated(payload.authenticated);
      setUser(payload.user);
      clearMessages();

      if (payload.token) {
        syncToken(payload.token);
      }
    };

    window.addEventListener(AUTH_SESSION_SYNC_EVENT, handleSessionSync);

    return () => {
      window.removeEventListener(AUTH_SESSION_SYNC_EVENT, handleSessionSync);
    };
  }, [clearMessages, syncToken]);

  const value = useMemo<AuthContextValue>(() => ({
    socket: socketRef.current,
    authReady,
    authenticated,
    user,
    token,
    errorMessage,
    infoMessage,
    hasPermission: (permission) => hasPermission(user, permission),
    clearMessages,
    login: (payload) => emitAuthEvent('auth:login', payload),
    register: (payload) => emitAuthEvent('auth:register', payload),
    recoverPassword: (payload) => emitAuthEvent('auth:recover-password', payload),
    resetPassword: (payload) => emitAuthEvent('auth:reset-password', payload),
    changePassword: (payload) => emitAuthEvent('auth:change-password', payload),
    requestAccountDeletion: () => emitAuthEvent('auth:request-account-deletion'),
    confirmAccountDeletion: (payload) => emitAuthEvent('auth:confirm-account-deletion', payload),
    updateProfile: (payload) => emitAuthEvent('auth:update-profile', payload),
    setCharacterSkin: (payload) => emitAuthEvent('player:set-skin', payload),
    chooseStarter: (payload) => emitAuthEvent('auth:choose-starter', payload),
    namePokemon: (payload) => emitAuthEvent('pokemon:name', payload),
    useInventoryItem: (payload) => emitAuthEvent('inventory:use-item', payload),
    teachInventoryMove: (payload) => emitAuthEvent('inventory:teach-move', payload),
    throwAwayInventoryItem: (payload) => emitAuthEvent('inventory:throw-away', payload),
    holdInventoryItem: (payload) => emitAuthEvent('inventory:hold-item', payload),
    takeHeldItem: (payload) => emitAuthEvent('inventory:take-held-item', payload),
    reorderPokemonParty: (payload) => emitAuthEvent('pokemon:reorder', payload),
    setFollowerEnabled: (payload) => emitAuthEvent('follower:set-enabled', payload),
    leavePetInHouse: (payload) => emitAuthEvent('house:pet-leave', payload),
    learnPokemonMove: (payload) => emitAuthEvent('pokemon:learn-move', payload),
    forgetPokemonMove: (payload) => emitAuthEvent('pokemon:forget-move', payload),
    depositPokemonToBox: (payload) => emitAuthEvent('pokemon:box-deposit', payload),
    withdrawPokemonFromBox: (payload) => emitAuthEvent('pokemon:box-withdraw', payload),
    movePokemonToBox: (payload) => emitAuthEvent('pokemon:box-move', payload),
    releasePokemonFromBox: (payload) => emitAuthEvent('pokemon:box-release', payload),
    createPokemonBox: () => emitAuthEvent('pokemon:box-create'),
    stylePokemonBox: (payload) => emitAuthEvent('pokemon:box-style', payload),
    depositItemToBox: (payload) => emitAuthEvent('item:box-deposit', payload),
    withdrawItemFromBox: (payload) => emitAuthEvent('item:box-withdraw', payload),
    moveItemToBox: (payload) => emitAuthEvent('item:box-move', payload),
    releaseItemFromBox: (payload) => emitAuthEvent('item:box-release', payload),
    createItemBox: () => emitAuthEvent('item:box-create'),
    styleItemBox: (payload) => emitAuthEvent('item:box-style', payload),
    depositPcMoney: (payload) => emitAuthEvent('pc:money-deposit', payload),
    withdrawPcMoney: (payload) => emitAuthEvent('pc:money-withdraw', payload),
    characterList,
    listCharacters: () => emitAuthEvent('character:list'),
    createCharacter: (payload) => emitAuthEvent('character:create', payload),
    selectCharacter: (payload) => emitAuthEvent('character:select', payload),
    deleteCharacter: (payload) => emitAuthEvent('character:delete', payload),
    restoreCharacter: (payload) => emitAuthEvent('character:restore', payload),
    healNpcParty: (payload) => emitAuthEvent('npc:heal-party', payload),
    buyFromNpcStore: (payload) => emitAuthEvent('npc:store-buy', payload),
    sellToNpcStore: (payload) => emitAuthEvent('npc:store-sell', payload),
    recoverUsername: (payload) => emitAuthEvent('auth:recover-username', payload),
    verifyEmail: (payload) => emitAuthEvent('auth:verify-email', payload),
    requestEmailValidation: () => emitAuthEvent('auth:request-email-validation'),
    logout
  }), [
    authReady,
    authenticated,
    characterList,
    clearMessages,
    emitAuthEvent,
    errorMessage,
    infoMessage,
    logout,
    token,
    user
  ]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
};
