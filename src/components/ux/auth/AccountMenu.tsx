import {
  Avatar,
  Badge,
  Box,
  Button,
  Divider,
  FormControl,
  FormHelperText,
  FormLabel,
  Grid,
  HStack,
  Icon,
  IconButton,
  Image,
  Input,
  Link,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Progress,
  SimpleGrid,
  Spinner,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  Textarea,
  VStack,
  useDisclosure,
  useToast
} from '@chakra-ui/react';
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import PasswordInput from './PasswordInput';
import {
  useAuth,
  type BattleHistoryEntry,
  type InventoryItem,
  type PokemonSummary
} from '../../../context/authContext';
import {
  DESIGNER_CACHE_UPDATED_EVENT,
  readStoredDesignerSectionPayload,
  type DesignerCacheUpdateDetail
} from '../../designer/designerCache';
import type { DesignerItemSeed, DesignerPokemonProfile } from '../../designer/designerSections';
import { getPokemonDisplayName, validatePokemonNickname } from '../game/pokemonName';
import { classifyInventoryItem, type ItemUsage } from '../game/itemUsage';
import { HOUSE_MENU_EVENT, HOUSE_PLACE_EVENT, useHouse } from '../../game/houses';
import { PET_MENU_EVENT, useHousePets } from '../../game/housePets';
import { GenderMark } from '../game/GenderMark';
import { fieldMovesForPokemon, type FieldMoveAction } from '../game/fieldMoves';
import { AppContext } from '../../../context/appContext';
import { getBackendBaseUrl } from '../../game/backendConfig';
import {
  applyAppearanceToSpritePath,
  getItemInternalId,
  getSpeciesInternalId,
  isEquipableBonusItem,
  isEquipableForSlot,
  resolveAppearanceEffect,
  type EquipmentSlot
} from '../game/equipableItems';
import GamepadSettings from './GamepadSettings';
import { isTextInputFocused } from '../../../input/gamepadConfig';
import {
  AudioSettingsSection,
  ControlsSettingsSection,
  DisplaySettingsSection,
  StorageSettingsSection,
  LanguageSettingsSection
} from './GameSettingsSections';
import { useGameSettings } from '../../../settings/gameSettings';
import { useT } from '../../../i18n';
import { useCompactUx } from '../useCompactUx';
import { UX_LAYER } from '../layers';
import { resolveServerAssetUrl } from '../../tilemap/serverAssets';
import WorldMapWindow, { FLY_MOVE_NAMES } from '../game/WorldMapWindow';
import {
  TrainerCardView,
  TRAINER_CARD_COLORS,
  EGG_ICON_SRC,
  type TrainerCardTeamMember
} from '../game/TrainerCard';
import {
  getCharacterSkinPreview,
  loadCharacterSkinCatalog,
  type CharacterSkinCatalogItem
} from '../game/characterSkinCatalog';
import FriendsWindow from '../game/social/FriendsWindow';
import TradeHistoryWindow from '../game/trade/TradeHistoryWindow';
import PrivateChatWindow from '../game/social/PrivateChatWindow';
import NotificationsBell from '../game/social/NotificationsBell';
import { useSocial } from '../game/social/SocialContext';
import { ChatSettingsSection } from './GameSettingsSections';
import { localizeServerMessage } from '../../../i18n/serverMessages';

type WindowKey = 'account' | 'characters' | 'settings' | 'bag' | 'pokemons' | 'map' | 'trainerCard' | 'battleHistory' | 'friends' | 'tradeHistory';
type PokemonStatsWindowId = `pokemonStats:${string}`;
type PrivateChatWindowId = `privateChat:${string}`;
type OpenWindowId = WindowKey | PokemonStatsWindowId | PrivateChatWindowId;

type WindowPosition = {
  x: number;
  y: number;
};

type DraggableWindowProps = {
  id: OpenWindowId;
  title: string;
  dragEnabled: boolean;
  position: WindowPosition;
  desktopWidth?: string;
  zIndex: number;
  onMove: (id: OpenWindowId, position: WindowPosition) => void;
  onFocus: (id: OpenWindowId) => void;
  onClose: (id: OpenWindowId) => void;
  children: ReactNode;
};

// i18n keys — resolved with t() at render time so titles follow the language.
const WINDOW_TITLE_KEYS: Record<WindowKey, string> = {
  account: 'menu.account',
  characters: 'menu.characters',
  settings: 'menu.settings',
  bag: 'menu.bag',
  pokemons: 'menu.pokemons',
  map: 'menu.map',
  trainerCard: 'menu.trainerCard',
  battleHistory: 'menu.battleHistory',
  friends: 'menu.friends',
  tradeHistory: 'menu.tradeHistory'
};

const DEFAULT_POSITIONS: Record<WindowKey, WindowPosition> = {
  account: { x: 48, y: 96 },
  characters: { x: 72, y: 114 },
  settings: { x: 96, y: 132 },
  bag: { x: 132, y: 84 },
  pokemons: { x: 168, y: 120 },
  map: { x: 120, y: 72 },
  trainerCard: { x: 210, y: 156 },
  battleHistory: { x: 246, y: 192 },
  friends: { x: 282, y: 108 },
  tradeHistory: { x: 300, y: 150 }
};

const WINDOW_POSITIONS_KEY = 'client-poke.io.ux.windowPositions';
const DRAG_SETTING_KEY = 'client-poke.io.ux.dragWindows';
const BUG_REPORT_URL = 'https://github.com/klys/pokecraft/issues';
const POKEMON_STATS_WINDOW_POSITION: WindowPosition = { x: 224, y: 96 };
const POKEMON_STATS_WINDOW_OFFSET = 28;

type PokemonCatalogEntry = {
  id: string;
  name: string;
  profile: DesignerPokemonProfile;
};

function stopUxEvent(event: React.SyntheticEvent) {
  event.stopPropagation();
}

function toPokemonCatalogEntry(item: DesignerItemSeed): PokemonCatalogEntry | null {
  if (!item.pokemonProfile) {
    return null;
  }

  return {
    id: item.id,
    name: item.name,
    profile: item.pokemonProfile
  };
}

function readPokemonCatalog() {
  return readStoredDesignerSectionPayload('pokemons').state.items
    .map(toPokemonCatalogEntry)
    .filter(Boolean) as PokemonCatalogEntry[];
}

function usePokemonCatalog() {
  const [catalog, setCatalog] = useState<PokemonCatalogEntry[]>(() => readPokemonCatalog());

  useEffect(() => {
    const syncCatalog = () => {
      setCatalog(readPokemonCatalog());
    };

    const handleDesignerCacheUpdate = (event: Event) => {
      const detail = (event as CustomEvent<DesignerCacheUpdateDetail>).detail;

      if (detail?.sectionKey === 'pokemons') {
        syncCatalog();
      }
    };

    syncCatalog();
    window.addEventListener(DESIGNER_CACHE_UPDATED_EVENT, handleDesignerCacheUpdate);

    return () => {
      window.removeEventListener(DESIGNER_CACHE_UPDATED_EVENT, handleDesignerCacheUpdate);
    };
  }, []);

  return useMemo(
    () => new Map(catalog.map((pokemon) => [pokemon.id, pokemon])),
    [catalog]
  );
}

function resolvePokemonCatalogEntry(
  pokemon: PokemonSummary,
  pokemonCatalog: Map<string, PokemonCatalogEntry>
) {
  const entry =
    pokemonCatalog.get(pokemon.sourcePokemonId ?? '') ?? pokemonCatalog.get(pokemon.id) ?? null;
  if (!entry || !pokemon.appearanceItemId) {
    return entry;
  }

  // An equipped appearance item (Equipo tab) re-skins the menu sprites the
  // same way the server re-skins the battle payload.
  const appearance = resolveAppearanceEffect(
    getItemInternalId({ id: pokemon.appearanceItemId }),
    getSpeciesInternalId(pokemon)
  );
  if (!appearance) {
    return entry;
  }
  return {
    ...entry,
    profile: {
      ...entry.profile,
      frontImageSrc: applyAppearanceToSpritePath(entry.profile.frontImageSrc, appearance, 'front'),
      backImageSrc: applyAppearanceToSpritePath(entry.profile.backImageSrc, appearance, 'back')
    }
  };
}

function MoreActionsIcon() {
  return (
    <Icon viewBox="0 0 24 24" boxSize={4}>
      <circle cx="6.5" cy="12" r="1.75" fill="currentColor" />
      <circle cx="12" cy="12" r="1.75" fill="currentColor" />
      <circle cx="17.5" cy="12" r="1.75" fill="currentColor" />
    </Icon>
  );
}

function PokemonStatTile({ label, value }: { label: string; value: string }) {
  return (
    <Box bg="whiteAlpha.100" border="1px solid rgba(255,255,255,0.12)" p={3} borderRadius="8px">
      <Text fontSize="xs" color="gray.400">{label}</Text>
      <Text fontWeight="700">{value}</Text>
    </Box>
  );
}

// Per-venomon stats windows (`pokemonStats:<uuid>`) and per-conversation chat
// windows (`privateChat:<uuid>`) must never reach localStorage: their ids
// change constantly, so persisting them grew the windowPositions blob without
// bound until any setItem on this origin threw QuotaExceededError (the
// designer cache shares the same ~5MB budget).
function withoutPokemonStatsPositions(positions: Record<string, WindowPosition>) {
  return Object.fromEntries(
    Object.entries(positions).filter(([key]) => (
      !isPokemonStatsWindowId(key as OpenWindowId) && !isPrivateChatWindowId(key as OpenWindowId)
    ))
  );
}

function persistWindowPositions(positions: Record<string, WindowPosition>) {
  try {
    window.localStorage.setItem(
      WINDOW_POSITIONS_KEY,
      JSON.stringify(withoutPokemonStatsPositions(positions))
    );
  } catch {
    // Quota exceeded or storage unavailable — keep positions in memory only.
  }
}

function loadStoredPositions() {
  try {
    const raw = window.localStorage.getItem(WINDOW_POSITIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    const stored = parsed && typeof parsed === 'object'
      ? withoutPokemonStatsPositions(parsed as Record<string, WindowPosition>)
      : {};

    // Rewrite pruned data so storage bloated by older builds shrinks back.
    if (parsed && Object.keys(stored).length !== Object.keys(parsed).length) {
      persistWindowPositions(stored);
    }

    return {
      ...DEFAULT_POSITIONS,
      ...stored
    } as Record<string, WindowPosition>;
  } catch {
    return DEFAULT_POSITIONS;
  }
}

function createPokemonStatsWindowId(pokemonId: string): PokemonStatsWindowId {
  return `pokemonStats:${pokemonId}`;
}

function isPokemonStatsWindowId(value: OpenWindowId): value is PokemonStatsWindowId {
  return value.startsWith('pokemonStats:');
}

function getPokemonIdFromStatsWindow(value: PokemonStatsWindowId) {
  return value.slice('pokemonStats:'.length);
}

function createPrivateChatWindowId(chatId: string): PrivateChatWindowId {
  return `privateChat:${chatId}`;
}

function isPrivateChatWindowId(value: OpenWindowId): value is PrivateChatWindowId {
  return value.startsWith('privateChat:');
}

function getChatIdFromWindow(value: PrivateChatWindowId) {
  return value.slice('privateChat:'.length);
}

function DraggableWindow({
  id,
  title,
  dragEnabled,
  position,
  desktopWidth = '460px',
  zIndex,
  onMove,
  onFocus,
  onClose,
  children
}: DraggableWindowProps) {
  // On touch/small screens the desktop mechanics (free-floating draggable
  // windows positioned in px) are unusable — windows land half off-screen and
  // dragging fights scrolling. Compact mode docks every window as a
  // full-width sheet instead. Width breakpoints alone can't decide this:
  // landscape phones are wider than the md breakpoint.
  const compact = useCompactUx();
  const canDrag = dragEnabled && !compact;
  const [gameSettings] = useGameSettings();
  const dragStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    onFocus(id);
    stopUxEvent(event);

    if (!canDrag) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: position.x,
      originY: position.y
    };
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const dragStart = dragStartRef.current;

    if (!dragStart || dragStart.pointerId !== event.pointerId) {
      return;
    }

    stopUxEvent(event);
    const desktopWidthValue = desktopWidth.endsWith('px')
      ? Number.parseInt(desktopWidth, 10)
      : 460;
    const maxX = Math.max(8, window.innerWidth - Math.min(desktopWidthValue, window.innerWidth - 24));
    const maxY = Math.max(8, window.innerHeight - 120);

    onMove(id, {
      x: Math.max(8, Math.min(dragStart.originX + event.clientX - dragStart.startX, maxX)),
      y: Math.max(8, Math.min(dragStart.originY + event.clientY - dragStart.startY, maxY))
    });
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current?.pointerId === event.pointerId) {
      dragStartRef.current = null;
    }
  };

  return (
    <Box
      // Settings -> Display -> Interface windows size.
      style={{ zoom: gameSettings.uiScale.interface } as React.CSSProperties}
      position="fixed"
      left={compact ? 2 : { base: 3, md: `${position.x}px` }}
      top={compact ? 2 : { base: 20, md: `${position.y}px` }}
      width={compact ? 'calc(100vw - 16px)' : { base: 'calc(100vw - 24px)', md: desktopWidth }}
      maxW={compact ? 'calc(100vw - 16px)' : 'calc(100vw - 24px)'}
      maxH={compact ? 'calc(100dvh - 16px)' : 'calc(100vh - 96px)'}
      overflow="hidden"
      bg="rgba(17, 24, 39, 0.97)"
      border="1px solid rgba(255,255,255,0.16)"
      borderRadius="8px"
      boxShadow="0 24px 60px rgba(0,0,0,0.42)"
      color="white"
      zIndex={zIndex}
      onClick={stopUxEvent}
      onMouseDown={stopUxEvent}
      onPointerDown={(event) => {
        onFocus(id);
        stopUxEvent(event);
      }}
      data-game-ux="true"
    >
      <HStack
        justify="space-between"
        px={compact ? 3 : 4}
        py={compact ? 2 : 3}
        bg="rgba(255,255,255,0.08)"
        cursor={canDrag ? 'move' : 'default'}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <Text fontWeight="700">{title}</Text>
        <Button
          aria-label={`Close ${title}`}
          size="sm"
          variant="ghost"
          color="white"
          onPointerDown={stopUxEvent}
          onMouseDown={stopUxEvent}
          onClick={() => onClose(id)}
        >
          X
        </Button>
      </HStack>
      <Box p={compact ? 3 : 4} overflowY="auto" maxH={compact ? 'calc(100dvh - 64px)' : 'calc(100vh - 156px)'}>
        {children}
      </Box>
    </Box>
  );
}

const SKIN_CHANGE_PRICE = 300;

/**
 * Danger-zone control that lets a user permanently delete their own account and
 * all related data. Deletion is two-step: request a numeric code by email, then
 * type it back to confirm. On success the server signs the socket out and the
 * auth context returns to the logged-out state (unmounting this window).
 */
function DeleteAccountSection() {
  const { user, requestAccountDeletion, confirmAccountDeletion } = useAuth();
  const t = useT();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [step, setStep] = useState<'intro' | 'code'>('intro');
  const [code, setCode] = useState('');

  const reset = () => {
    setStep('intro');
    setCode('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSendCode = () => {
    requestAccountDeletion();
    setStep('code');
  };

  const trimmedCode = code.trim();

  return (
    <>
      <Divider borderColor="whiteAlpha.300" />
      <Box borderWidth="1px" borderColor="red.400" borderRadius="8px" p={3}>
        <Text fontWeight="700" color="red.300">{t('account.dangerZone')}</Text>
        <Text fontSize="sm" color="gray.400" mt={1}>{t('account.deleteAccountHelp')}</Text>
        <Button mt={3} size="sm" colorScheme="red" variant="outline" onClick={onOpen}>
          {t('account.deleteAccount')}
        </Button>
      </Box>

      <Modal isOpen={isOpen} onClose={handleClose} isCentered>
        <ModalOverlay zIndex={UX_LAYER.SYSTEM_MODAL} />
        <ModalContent
          bg="gray.800"
          color="white"
          containerProps={{ zIndex: UX_LAYER.SYSTEM_MODAL }}
        >
          <ModalHeader color="red.300">{t('account.deleteAccount')}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            {step === 'intro' ? (
              <VStack align="stretch" spacing={3}>
                <Text>{t('account.deleteConfirmWarning')}</Text>
                <Text fontSize="sm" color="gray.400">
                  {t('account.deleteCodeIntro', { email: user?.email ?? '' })}
                </Text>
              </VStack>
            ) : (
              <VStack align="stretch" spacing={3}>
                <Text fontSize="sm" color="gray.400">
                  {t('account.deleteCodeSent', { email: user?.email ?? '' })}
                </Text>
                <FormControl>
                  <FormLabel>{t('account.deleteCodeLabel')}</FormLabel>
                  <Input
                    value={code}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                </FormControl>
                <Link color="teal.200" fontSize="sm" onClick={() => requestAccountDeletion()}>
                  {t('account.deleteResendCode')}
                </Link>
              </VStack>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" mr={3} onClick={handleClose}>
              {t('account.cancel')}
            </Button>
            {step === 'intro' ? (
              <Button colorScheme="red" onClick={handleSendCode}>
                {t('account.deleteSendCode')}
              </Button>
            ) : (
              <Button
                colorScheme="red"
                isDisabled={trimmedCode.length < 4}
                onClick={() => confirmAccountDeletion({ code: trimmedCode })}
              >
                {t('account.deleteConfirmButton')}
              </Button>
            )}
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}

function ProfileTab() {
  const { user, changePassword, updateProfile } = useAuth();
  const t = useT();
  const [profileImage, setProfileImage] = useState(user?.profileImage ?? '');
  const [description, setDescription] = useState(user?.description ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    setProfileImage(user?.profileImage ?? '');
    setDescription(user?.description ?? '');
  }, [user?.description, user?.profileImage]);

  return (
    <VStack align="stretch" spacing={4}>
      <HStack spacing={4}>
        <Avatar name={user?.name} src={user?.profileImage} size="lg" />
        <Box>
          <Text fontWeight="700">{user?.name}</Text>
          <Text color="gray.300">@{user?.username}</Text>
          <Text color="gray.300">{user?.email}</Text>
        </Box>
      </HStack>
      <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
        <Box bg="whiteAlpha.100" p={3} borderRadius="8px">
          <Text fontSize="xs" color="gray.400">{t('account.emailStatus')}</Text>
          <Badge colorScheme={user?.emailVerified ? 'green' : 'yellow'}>
            {user?.emailVerified ? t('account.verified') : t('account.pending')}
          </Badge>
        </Box>
        <Box bg="whiteAlpha.100" p={3} borderRadius="8px">
          <Text fontSize="xs" color="gray.400">{t('account.userId')}</Text>
          <Text>{user?.id}</Text>
        </Box>
      </SimpleGrid>
      <Divider borderColor="whiteAlpha.300" />
      <FormControl>
        <FormLabel>{t('account.profileImage')}</FormLabel>
        <Input value={profileImage} onChange={(event) => setProfileImage(event.target.value)} />
      </FormControl>
      <FormControl>
        <FormLabel>{t('account.description')}</FormLabel>
        <Textarea
          resize="none"
          maxLength={50}
          value={description}
          onChange={(event) => setDescription(event.target.value.slice(0, 50))}
        />
        <FormHelperText color="gray.400">{description.length}/50</FormHelperText>
      </FormControl>
      <Button colorScheme="teal" onClick={() => updateProfile({ profileImage, description })}>
        {t('account.saveProfile')}
      </Button>
      <Divider borderColor="whiteAlpha.300" />
      <FormControl>
        <FormLabel>{t('account.currentPassword')}</FormLabel>
        <PasswordInput value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
      </FormControl>
      <FormControl>
        <FormLabel>{t('account.newPassword')}</FormLabel>
        <PasswordInput value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
      </FormControl>
      <Button
        onClick={() => {
          changePassword({ currentPassword, newPassword });
          setCurrentPassword('');
          setNewPassword('');
        }}
      >
        {t('account.changePassword')}
      </Button>
      <Link href={BUG_REPORT_URL} isExternal color="teal.200" fontWeight="700">
        {t('account.reportBug')}
      </Link>
      <DeleteAccountSection />
    </VStack>
  );
}

/** Keeps the character-skin catalog fresh from the designer cache, and joins
 * the "players" section over the socket so it populates on a cold load. */
function useCharacterSkinCatalog(): CharacterSkinCatalogItem[] {
  const { socket, authReady, authenticated } = useAuth();
  const [catalog, setCatalog] = useState<CharacterSkinCatalogItem[]>(() => loadCharacterSkinCatalog());

  useEffect(() => {
    const sync = () => setCatalog(loadCharacterSkinCatalog());
    const handle = (event: Event) => {
      const detail = (event as CustomEvent<DesignerCacheUpdateDetail>).detail;
      if (detail?.sectionKey === 'players') {
        sync();
      }
    };
    sync();
    window.addEventListener(DESIGNER_CACHE_UPDATED_EVENT, handle);
    return () => window.removeEventListener(DESIGNER_CACHE_UPDATED_EVENT, handle);
  }, []);

  useEffect(() => {
    if (!authReady || !authenticated || !socket) {
      return undefined;
    }
    socket.emit('designer:section:join', { sectionKey: 'players' });
    return () => {
      socket.emit('designer:section:leave', { sectionKey: 'players' });
    };
  }, [authReady, authenticated, socket]);

  return catalog;
}

function SkinShopTab() {
  const { user, setCharacterSkin } = useAuth();
  const t = useT();
  const skins = useCharacterSkinCatalog();
  const money = user?.money ?? 0;
  const currentSkinId = user?.characterSkinId ?? '';
  const canAfford = money >= SKIN_CHANGE_PRICE;

  return (
    <VStack align="stretch" spacing={4}>
      <HStack justify="space-between">
        <Text color="gray.300">{t('skin.intro', { price: String(SKIN_CHANGE_PRICE) })}</Text>
        <Badge colorScheme="yellow">${money}</Badge>
      </HStack>
      {skins.length === 0 ? (
        <Text color="yellow.200">{t('skin.empty')}</Text>
      ) : (
        <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
          {skins.map((skin) => {
            const previewSrc = getCharacterSkinPreview(skin.profile);
            const isCurrent = skin.id === currentSkinId;
            return (
              <Box
                key={skin.id}
                p={3}
                borderRadius="8px"
                border={isCurrent ? '2px solid #38b2ac' : '1px solid rgba(255,255,255,0.14)'}
                bg={isCurrent ? 'rgba(20, 184, 166, 0.16)' : 'whiteAlpha.100'}
              >
                <Box
                  minH="120px"
                  display="flex"
                  alignItems="center"
                  justifyContent="center"
                  borderRadius="8px"
                  bg="rgba(255,255,255,0.04)"
                  border="1px dashed rgba(255,255,255,0.12)"
                >
                  {previewSrc ? (
                    <Image
                      src={previewSrc}
                      alt={skin.name}
                      maxH="96px"
                      objectFit="contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  ) : (
                    <Text color="gray.400">{t('skin.noPreview')}</Text>
                  )}
                </Box>
                <Box mt={2}>
                  <Text fontWeight="800" noOfLines={1}>{skin.name}</Text>
                  <HStack mt={1} justify="space-between" align="center" spacing={2}>
                    <Text fontSize="xs" color="gray.400" noOfLines={1} flex="1" minW={0}>
                      {skin.category}
                    </Text>
                    {isCurrent ? (
                      <Badge colorScheme="teal" flexShrink={0}>{t('skin.wearing')}</Badge>
                    ) : (
                      <Button
                        size="sm"
                        colorScheme="teal"
                        flexShrink={0}
                        isDisabled={!canAfford}
                        title={canAfford ? undefined : t('skin.notEnough', { price: String(SKIN_CHANGE_PRICE) })}
                        onClick={() => setCharacterSkin({ characterSkinId: skin.id })}
                      >
                        {t('skin.change', { price: String(SKIN_CHANGE_PRICE) })}
                      </Button>
                    )}
                  </HStack>
                </Box>
              </Box>
            );
          })}
        </SimpleGrid>
      )}
      {!canAfford ? (
        <Text color="gray.400" fontSize="sm">{t('skin.notEnough', { price: String(SKIN_CHANGE_PRICE) })}</Text>
      ) : null}
    </VStack>
  );
}

function CardColorTab() {
  const { user, updateProfile } = useAuth();
  const t = useT();
  const party = (user?.pokemonParty ?? []).slice(0, 6);
  const currentColor = user?.trainerCardColor || TRAINER_CARD_COLORS[0].key;

  return (
    <VStack align="stretch" spacing={4}>
      <Text color="gray.300">{t('card.intro')}</Text>
      <SimpleGrid columns={{ base: 5, sm: 10 }} spacing={2}>
        {TRAINER_CARD_COLORS.map((color) => (
          <Box
            key={color.key}
            as="button"
            type="button"
            aria-label={color.label}
            title={color.label}
            height="34px"
            borderRadius="8px"
            bg={color.swatch}
            border={currentColor === color.key ? '3px solid white' : '1px solid rgba(255,255,255,0.3)'}
            onClick={() => updateProfile({ trainerCardColor: color.key })}
          />
        ))}
      </SimpleGrid>
      <Divider borderColor="whiteAlpha.300" />
      <Text fontSize="xs" color="gray.400" textTransform="uppercase">{t('card.preview')}</Text>
      <TrainerCardView
        name={user?.name}
        username={user?.username}
        trainerId={user?.id}
        description={user?.description}
        characterSkinId={user?.characterSkinId}
        badges={user?.badges ?? []}
        team={toTrainerCardTeam(party)}
        colorKey={currentColor}
        medalsLabel={t('trainer.gymMedals')}
        teamLabel={t('trainer.team')}
        noDescription={t('trainer.noDescription')}
      />
    </VStack>
  );
}

function AccountWindow() {
  const t = useT();
  const tabs: Array<{ key: string; label: string; content: ReactNode }> = [
    { key: 'profile', label: t('account.tab.profile'), content: <ProfileTab /> },
    { key: 'skin', label: t('account.tab.skin'), content: <SkinShopTab /> },
    { key: 'card', label: t('account.tab.card'), content: <CardColorTab /> }
  ];

  return (
    <Tabs colorScheme="teal" variant="soft-rounded" isLazy>
      <TabList flexWrap="wrap" gap={2}>
        {tabs.map((tab) => <Tab key={tab.key}>{tab.label}</Tab>)}
      </TabList>
      <TabPanels>
        {tabs.map((tab) => <TabPanel key={tab.key} px={0}>{tab.content}</TabPanel>)}
      </TabPanels>
    </Tabs>
  );
}

/**
 * Account characters manager. The permanent @account handle owns up to
 * `maxCharacters` characters; gameplay state (party, money, badges, position,
 * bag) belongs to the selected one. Selecting another character makes the
 * server drop this session's world entity — the `character:changed`
 * ("selected") reply reloads the page so the game re-joins as it.
 */
function CharactersWindow() {
  const {
    user,
    characterList,
    listCharacters,
    createCharacter,
    selectCharacter,
    deleteCharacter,
    restoreCharacter
  } = useAuth();
  const t = useT();
  const skins = useCharacterSkinCatalog();
  const [newName, setNewName] = useState('');

  // Refresh the roster on open; every successful character action is followed
  // by a fresh auth:session, which keeps user.characters current after that.
  useEffect(() => {
    listCharacters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const characters = user?.characters ?? [];
  const activeCharacterId = user?.characterId;
  const maxCharacters = characterList?.maxCharacters ?? 6;
  const aliveCount = characters.filter((character) => !character.deletedAt).length;
  const canCreate = aliveCount < maxCharacters;

  const trimmedName = newName.trim();
  // Client-side hint only — the server validates (letters only, 2-30).
  const nameLooksValid = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,30}$/.test(trimmedName);

  const handleCreate = () => {
    if (!nameLooksValid) {
      return;
    }
    createCharacter({ name: trimmedName });
    setNewName('');
  };

  return (
    <VStack align="stretch" spacing={4}>
      <HStack justify="space-between">
        <Text fontWeight="800" fontSize="lg" noOfLines={1}>
          @{user?.accountName || user?.username}
        </Text>
        <Badge colorScheme="teal" flexShrink={0}>
          {t('characters.slots', { count: String(aliveCount), max: String(maxCharacters) })}
        </Badge>
      </HStack>

      <VStack align="stretch" spacing={2}>
        {characters.map((character) => {
          const isActive = character.characterId === activeCharacterId;
          const isDeleted = Boolean(character.deletedAt);
          const previewSrc = getCharacterSkinPreview(
            skins.find((skin) => skin.id === character.characterSkinId)?.profile
          );
          const lastPlayed = character.lastPlayedAt ? new Date(character.lastPlayedAt) : null;
          const lastPlayedLabel =
            lastPlayed && !Number.isNaN(lastPlayed.getTime()) ? lastPlayed.toLocaleString() : '—';

          return (
            <Box
              key={character.characterId}
              bg={isActive ? 'rgba(20, 184, 166, 0.16)' : 'whiteAlpha.100'}
              border={isActive ? '2px solid #38b2ac' : '1px solid rgba(255,255,255,0.14)'}
              borderRadius="8px"
              p={3}
              opacity={isDeleted ? 0.5 : 1}
            >
              <HStack justify="space-between" align="start" spacing={3}>
                <HStack spacing={3} minW={0} align="center">
                  <Box
                    boxSize="48px"
                    flexShrink={0}
                    display="flex"
                    alignItems="flex-end"
                    justifyContent="center"
                    bg="blackAlpha.400"
                    borderRadius="8px"
                    border="1px solid rgba(255,255,255,0.14)"
                    overflow="hidden"
                  >
                    {previewSrc ? (
                      <Image
                        src={previewSrc}
                        alt={character.characterName}
                        maxH="44px"
                        objectFit="contain"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    ) : (
                      <Text fontWeight="900" fontSize="lg" opacity={0.7} alignSelf="center">
                        {character.characterName.slice(0, 1).toUpperCase()}
                      </Text>
                    )}
                  </Box>
                  <Box minW={0}>
                    <HStack spacing={2}>
                      <Text fontWeight="800" noOfLines={1}>{character.characterName}</Text>
                      {isActive ? (
                        <Badge colorScheme="teal" flexShrink={0}>{t('characters.active')}</Badge>
                      ) : null}
                      {isDeleted ? (
                        <Badge colorScheme="red" flexShrink={0}>{t('characters.deleted')}</Badge>
                      ) : null}
                    </HStack>
                    <Text fontSize="xs" color="gray.400" noOfLines={1}>
                      {`${t('characters.badges')}: ${character.badges.length} · ${t('characters.money')}: $${character.money} · ${t('characters.party')}: ${character.partyCount}`}
                    </Text>
                    <Text fontSize="xs" color="gray.500" noOfLines={1}>
                      {`${t('characters.lastPlayed')}: ${lastPlayedLabel}`}
                    </Text>
                  </Box>
                </HStack>
                <HStack spacing={2} flexShrink={0}>
                  {isDeleted ? (
                    <Button
                      size="xs"
                      colorScheme="yellow"
                      onClick={() => restoreCharacter({ characterId: character.characterId })}
                    >
                      {t('characters.restore')}
                    </Button>
                  ) : !isActive ? (
                    <>
                      <Button
                        size="xs"
                        colorScheme="teal"
                        onClick={() => {
                          if (window.confirm(t('characters.playConfirm', { name: character.characterName }))) {
                            selectCharacter({ characterId: character.characterId });
                          }
                        }}
                      >
                        {t('characters.play')}
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        colorScheme="red"
                        onClick={() => {
                          if (window.confirm(t('characters.deleteConfirm', { name: character.characterName }))) {
                            deleteCharacter({ characterId: character.characterId });
                          }
                        }}
                      >
                        {t('characters.delete')}
                      </Button>
                    </>
                  ) : null}
                </HStack>
              </HStack>
            </Box>
          );
        })}
      </VStack>

      <Divider borderColor="whiteAlpha.300" />
      <Box>
        <Text fontWeight="700" mb={2}>{t('characters.createTitle')}</Text>
        {canCreate ? (
          <>
            <HStack>
              <Input
                value={newName}
                placeholder={t('characters.namePlaceholder')}
                maxLength={30}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter') {
                    handleCreate();
                  }
                }}
              />
              <Button colorScheme="teal" isDisabled={!nameLooksValid} onClick={handleCreate}>
                {t('characters.create')}
              </Button>
            </HStack>
            <Text fontSize="xs" color="gray.400" mt={1}>{t('characters.nameHint')}</Text>
          </>
        ) : (
          <Text color="yellow.200" fontSize="sm">
            {t('characters.maxReached', { max: String(maxCharacters) })}
          </Text>
        )}
      </Box>
    </VStack>
  );
}

function SettingsWindow({
  dragEnabled,
  setDragEnabled,
  resetPositions
}: {
  dragEnabled: boolean;
  setDragEnabled: (value: boolean) => void;
  resetPositions: () => void;
}) {
  const t = useT();

  const tabs: Array<{ key: string; label: string; content: ReactNode }> = [
    {
      key: 'gamepad',
      label: t('gamepad.title'),
      content: <GamepadSettings />
    },
    {
      key: 'display',
      label: t('settings.display.title'),
      content: (
        <VStack align="stretch" spacing={4}>
          <DisplaySettingsSection />
          <StorageSettingsSection />
          <Button
            colorScheme={dragEnabled ? 'teal' : 'gray'}
            onClick={() => setDragEnabled(!dragEnabled)}
          >
            {dragEnabled ? t('settings.disableDrag') : t('settings.enableDrag')}
          </Button>
          <Button variant="outline" color="white" borderColor="whiteAlpha.400" onClick={resetPositions}>
            {t('settings.resetPositions')}
          </Button>
        </VStack>
      )
    },
    {
      key: 'audio',
      label: t('settings.audio.title'),
      content: <AudioSettingsSection />
    },
    {
      key: 'controls',
      label: t('settings.controls.title'),
      content: <ControlsSettingsSection />
    },
    {
      key: 'chat',
      label: t('settings.chat.title'),
      content: <ChatSettingsSection />
    },
    {
      key: 'language',
      label: t('settings.language.title'),
      content: <LanguageSettingsSection />
    }
  ];

  return (
    <Tabs colorScheme="teal" variant="soft-rounded">
      <TabList flexWrap="wrap" gap={2}>
        {tabs.map((tab) => <Tab key={tab.key}>{tab.label}</Tab>)}
      </TabList>
      <TabPanels>
        {tabs.map((tab) => <TabPanel key={tab.key} px={0}>{tab.content}</TabPanel>)}
      </TabPanels>
    </Tabs>
  );
}

/** One selectable party Venomon card in the item-target modal. */
function ItemTargetCard({
  pokemon,
  iconSrc,
  onSelect
}: {
  pokemon: PokemonSummary;
  iconSrc: string;
  onSelect: () => void;
}) {
  const t = useT();
  const fainted = pokemon.hp <= 0;
  const hpRatio = pokemon.maxHp > 0 ? pokemon.hp / pokemon.maxHp : 0;
  const hpColor = fainted ? 'red' : hpRatio > 0.5 ? 'green' : hpRatio > 0.2 ? 'yellow' : 'red';

  return (
    <Button
      onClick={onSelect}
      variant="outline"
      height="auto"
      justifyContent="flex-start"
      p={3}
      borderColor="whiteAlpha.300"
      _hover={{ borderColor: 'teal.300', bg: 'whiteAlpha.100' }}
      width="100%"
    >
      <HStack spacing={3} width="100%" align="center">
        <Box boxSize="42px" flexShrink={0} display="flex" alignItems="center" justifyContent="center">
          {iconSrc ? (
            <Image
              src={iconSrc}
              alt={getPokemonDisplayName(pokemon)}
              boxSize="42px"
              objectFit="contain"
              style={{ imageRendering: 'pixelated' }}
            />
          ) : (
            <Text fontFamily="mono" fontWeight="800">
              {(pokemon.nickname || pokemon.name).slice(0, 2).toUpperCase()}
            </Text>
          )}
        </Box>
        <Box flex={1} minW={0} textAlign="left">
          <HStack justify="space-between">
            <HStack spacing={0} minW={0}>
              <Text fontWeight="700" noOfLines={1}>{getPokemonDisplayName(pokemon)}</Text>
              <GenderMark gender={pokemon.gender} />
            </HStack>
            <Badge>Lv {pokemon.level}</Badge>
          </HStack>
          <HStack mt={1} spacing={2}>
            <Progress
              value={hpRatio * 100}
              colorScheme={hpColor}
              size="sm"
              borderRadius="full"
              flex={1}
            />
            <Text fontSize="xs" color="gray.300" whiteSpace="nowrap">
              {fainted ? t('bag.fainted') : `${pokemon.hp}/${pokemon.maxHp}`}
            </Text>
          </HStack>
        </Box>
      </HStack>
    </Button>
  );
}

/** Modal to pick a Venomon (and, for PP items, one of its moves) for an item. */
function ItemTargetModal({
  item,
  usage,
  party,
  pokemonCatalog,
  onSelect,
  onCancel
}: {
  item: InventoryItem;
  usage: ItemUsage;
  party: PokemonSummary[];
  pokemonCatalog: Map<string, PokemonCatalogEntry>;
  onSelect: (targetPokemonId: string, targetMoveName?: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [selectedPokemonId, setSelectedPokemonId] = useState<string | null>(null);
  // Eggs can't be healed, fed, or have items used on them — hide them here.
  const targetableParty = party.filter((pokemon) => !pokemon.isEgg);
  const selectedPokemon = targetableParty.find((pokemon) => pokemon.id === selectedPokemonId) ?? null;
  const needsMove = usage.target === 'pokemon-move';

  const iconFor = (pokemon: PokemonSummary) =>
    resolveServerAssetUrl(resolvePokemonCatalogEntry(pokemon, pokemonCatalog)?.profile.iconImageSrc ?? '');

  const handlePokemonClick = (pokemon: PokemonSummary) => {
    if (needsMove) {
      setSelectedPokemonId(pokemon.id);
    } else {
      onSelect(pokemon.id);
    }
  };

  return (
    <Modal isOpen onClose={onCancel} isCentered size="sm" scrollBehavior="inside">
      <ModalOverlay zIndex={UX_LAYER.SYSTEM_MODAL} />
      <ModalContent
        bg="#1f2937"
        color="white"
        onClick={stopUxEvent}
        containerProps={{ zIndex: UX_LAYER.SYSTEM_MODAL }}
      >
        <ModalHeader>
          {needsMove && selectedPokemon
            ? t('bag.chooseMove', { name: getPokemonDisplayName(selectedPokemon) })
            : t('bag.useOn', { name: item.name })}
        </ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          {targetableParty.length === 0 ? (
            <Text color="gray.300">{t('bag.noParty')}</Text>
          ) : needsMove && selectedPokemon ? (
            <VStack align="stretch" spacing={2}>
              {(selectedPokemon.moves ?? []).length === 0 ? (
                <Text color="gray.300">{t('bag.noMoves')}</Text>
              ) : (
                (selectedPokemon.moves ?? []).map((move) => {
                  const pp = selectedPokemon.movePp?.[move];
                  return (
                    <Button
                      key={move}
                      variant="outline"
                      borderColor="whiteAlpha.300"
                      justifyContent="space-between"
                      onClick={() => onSelect(selectedPokemon.id, move)}
                    >
                      <Text>{move}</Text>
                      {typeof pp === 'number' ? (
                        <Badge>PP {pp}</Badge>
                      ) : null}
                    </Button>
                  );
                })
              )}
            </VStack>
          ) : (
            <VStack align="stretch" spacing={2}>
              {targetableParty.map((pokemon) => (
                <ItemTargetCard
                  key={pokemon.id}
                  pokemon={pokemon}
                  iconSrc={iconFor(pokemon)}
                  onSelect={() => handlePokemonClick(pokemon)}
                />
              ))}
            </VStack>
          )}
        </ModalBody>
        <ModalFooter>
          {needsMove && selectedPokemon ? (
            <Button variant="ghost" mr="auto" onClick={() => setSelectedPokemonId(null)}>
              {t('battle.back')}
            </Button>
          ) : null}
          <Button variant="outline" borderColor="whiteAlpha.400" onClick={onCancel}>
            {t('bag.cancel')}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

function BagWindow({ onOpenWorldMap, onRequestClose }: { onOpenWorldMap: () => void; onRequestClose?: () => void }) {
  const {
    user,
    useInventoryItem: requestUseInventoryItem,
    teachInventoryMove,
    throwAwayInventoryItem
  } = useAuth();
  const t = useT();
  const toast = useToast();
  const pokemonCatalog = usePokemonCatalog();
  const items = user?.inventory ?? [];
  const party = user?.pokemonParty ?? [];
  const [targetSelection, setTargetSelection] = useState<
    { item: InventoryItem; usage: ItemUsage } | null
  >(null);
  const [replacePrompt, setReplacePrompt] = useState<
    { item: InventoryItem; targetPokemonId: string; moves: string[] } | null
  >(null);
  const categories: Array<{ key: InventoryItem['category'] | 'all'; label: string }> = [
    { key: 'all', label: t('bag.all') },
    { key: 'usable', label: t('bag.usable') },
    { key: 'berries', label: t('bag.berries') },
    { key: 'moves', label: t('bag.moves') },
    { key: 'quest', label: t('bag.quest') },
    { key: 'furniture', label: t('bag.furniture') }
  ];
  // Furniture can only be placed while standing inside one's own house.
  const { players, myplayer } = useContext(AppContext);
  const myMapId =
    (Object.values(players ?? {}).find((player: any) => player?.playerId === myplayer) as any)?.currentMapId ?? null;
  const currentHouse = useHouse(myMapId);
  const canPlaceFurniture = Boolean(currentHouse?.isOwner);
  const handlePlace = (item: InventoryItem) => {
    if (!canPlaceFurniture) {
      toast({ status: 'info', title: t('bag.placeHint'), position: 'top' });
      return;
    }
    window.dispatchEvent(
      new CustomEvent(HOUSE_PLACE_EVENT, { detail: { itemId: item.id, itemName: item.name } })
    );
    onRequestClose?.();
  };

  const requireParty = () => {
    if (party.length === 0) {
      toast({ status: 'warning', title: t('bag.noParty'), position: 'top' });
      return false;
    }
    return true;
  };

  const handleUse = (item: InventoryItem) => {
    const usage = classifyInventoryItem(item);

    if (!usage.usable) {
      toast({ status: 'info', title: t('bag.cantUse', { name: item.name }), position: 'top' });
      return;
    }

    // Town Map (and similar) are handled entirely client-side.
    if (usage.clientAction === 'town-map') {
      onOpenWorldMap();
      return;
    }

    // Fishing rods cast at the faced water tile through the shared water
    // interaction flow (bobber UI + server-validated fishing:cast).
    if (usage.clientAction === 'fishing') {
      window.dispatchEvent(
        new CustomEvent('pokecraft:use-rod', { detail: { itemId: item.id } })
      );
      return;
    }

    // No target needed (Repel, Escape Rope, Sacred Ash, Poké Flute, key items).
    if (usage.target === 'none') {
      requestUseInventoryItem({ itemId: item.id });
      return;
    }

    if (!requireParty()) {
      return;
    }
    setTargetSelection({ item, usage });
  };

  const handleTeach = (item: InventoryItem) => {
    if (!requireParty()) {
      return;
    }
    setTargetSelection({ item, usage: { target: 'pokemon', usable: true } });
  };

  const handleTargetSelected = (targetPokemonId: string, targetMoveName?: string) => {
    const selection = targetSelection;
    setTargetSelection(null);
    if (!selection) {
      return;
    }
    if (selection.item.category === 'moves') {
      // A Venomon that already knows four moves must forget one first — show the
      // replace picker before sending (the server also enforces this).
      const target = party.find((pokemon) => pokemon.id === targetPokemonId);
      const knownMoves = target?.moves ?? [];
      if (knownMoves.length >= 4) {
        setReplacePrompt({ item: selection.item, targetPokemonId, moves: knownMoves });
      } else {
        teachInventoryMove({ itemId: selection.item.id, targetPokemonId });
      }
    } else {
      requestUseInventoryItem({ itemId: selection.item.id, targetPokemonId, targetMoveName });
    }
  };

  const handleReplaceMove = (replaceMoveName: string) => {
    const prompt = replacePrompt;
    setReplacePrompt(null);
    if (!prompt) {
      return;
    }
    teachInventoryMove({
      itemId: prompt.item.id,
      targetPokemonId: prompt.targetPokemonId,
      replaceMoveName
    });
  };

  const handleThrowAway = (item: InventoryItem) => {
    const quantityText = window.prompt(t('bag.throwAwayPrompt', { name: item.name }), '1');
    const quantity = quantityText ? Number.parseInt(quantityText, 10) : Number.NaN;

    if (!Number.isFinite(quantity) || quantity <= 0) {
      return;
    }

    throwAwayInventoryItem({
      itemId: item.id,
      quantity: Math.min(item.quantity, Math.round(quantity))
    });
  };

  return (
    <Tabs colorScheme="teal" variant="soft-rounded">
      <TabList flexWrap="wrap" gap={2}>
        {categories.map((category) => <Tab key={category.key}>{category.label}</Tab>)}
      </TabList>
      <TabPanels>
        {categories.map((category) => {
          const filteredItems = category.key === 'all'
            ? items
            : items.filter((item) => item.category === category.key);

          return (
            <TabPanel key={category.key} px={0}>
              <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
                {filteredItems.map((item) => (
                  <Box
                    key={item.id}
                    title={item.description}
                    bg="whiteAlpha.100"
                    border="1px solid rgba(255,255,255,0.12)"
                    p={3}
                    borderRadius="8px"
                  >
                    <HStack justify="space-between">
                      <Text fontWeight="700">{item.name}</Text>
                      <Badge>x{item.quantity}</Badge>
                    </HStack>
                    <Text color="gray.300" fontSize="sm">{item.description}</Text>
                    <HStack mt={3} spacing={2} flexWrap="wrap">
                      {item.category === 'usable' ||
                      item.category === 'berries' ||
                      item.category === 'quest' ? (
                        <Button size="xs" colorScheme="teal" onClick={() => handleUse(item)}>
                          {t('bag.use')}
                        </Button>
                      ) : null}
                      {item.category === 'moves' ? (
                        <Button size="xs" colorScheme="purple" onClick={() => handleTeach(item)}>
                          {t('bag.teach')}
                        </Button>
                      ) : null}
                      {item.category === 'furniture' ? (
                        <Button
                          size="xs"
                          colorScheme="orange"
                          title={canPlaceFurniture ? undefined : t('bag.placeHint')}
                          opacity={canPlaceFurniture ? 1 : 0.6}
                          onClick={() => handlePlace(item)}
                          data-bag-place={item.id}
                        >
                          {t('bag.place')}
                        </Button>
                      ) : null}
                      <Button
                        size="xs"
                        variant="outline"
                        color="white"
                        borderColor="whiteAlpha.400"
                        onClick={() => handleThrowAway(item)}
                      >
                        {t('bag.throwAway')}
                      </Button>
                    </HStack>
                  </Box>
                ))}
                {filteredItems.length === 0 ? <Text color="gray.400">{t('bag.empty')}</Text> : null}
              </SimpleGrid>
            </TabPanel>
          );
        })}
      </TabPanels>
      {targetSelection ? (
        <ItemTargetModal
          item={targetSelection.item}
          usage={targetSelection.usage}
          party={party}
          pokemonCatalog={pokemonCatalog}
          onSelect={handleTargetSelected}
          onCancel={() => setTargetSelection(null)}
        />
      ) : null}
      {replacePrompt ? (
        <Modal isOpen onClose={() => setReplacePrompt(null)} isCentered>
          <ModalOverlay zIndex={UX_LAYER.SYSTEM_MODAL} />
          <ModalContent
            bg="gray.800"
            color="white"
            containerProps={{ zIndex: UX_LAYER.SYSTEM_MODAL }}
          >
            <ModalHeader>{t('bag.replaceMoveTitle')}</ModalHeader>
            <ModalCloseButton />
            <ModalBody>
              <Text color="gray.300" fontSize="sm" mb={3}>
                {t('bag.replaceMovePrompt')}
              </Text>
              <VStack align="stretch" spacing={2}>
                {replacePrompt.moves.map((move) => (
                  <Button
                    key={move}
                    variant="outline"
                    borderColor="whiteAlpha.400"
                    justifyContent="flex-start"
                    onClick={() => handleReplaceMove(move)}
                  >
                    {move}
                  </Button>
                ))}
              </VStack>
            </ModalBody>
            <ModalFooter>
              <Button variant="ghost" onClick={() => setReplacePrompt(null)}>
                {t('bag.cancel') ?? 'Cancel'}
              </Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
      ) : null}
    </Tabs>
  );
}

/** Maps party Venomon to the shared Trainer Card team-icon shape. */
function toTrainerCardTeam(party: PokemonSummary[]): TrainerCardTeamMember[] {
  return party.map((pokemon) => ({
    name: pokemon.name,
    nickname: pokemon.nickname,
    sourcePokemonId: pokemon.sourcePokemonId,
    id: pokemon.id,
    isEgg: pokemon.isEgg
  }));
}

function TrainerCardWindow({ openBattleHistory }: { openBattleHistory: () => void }) {
  const { user } = useAuth();
  const t = useT();
  const party = (user?.pokemonParty ?? []).slice(0, 6);

  return (
    <TrainerCardView
      name={user?.name}
      username={user?.username}
      trainerId={user?.id}
      money={user?.money ?? 0}
      description={user?.description}
      characterSkinId={user?.characterSkinId}
      badges={user?.badges ?? []}
      team={toTrainerCardTeam(party)}
      colorKey={user?.trainerCardColor}
      medalsLabel={t('trainer.gymMedals')}
      teamLabel={t('trainer.team')}
      noDescription={t('trainer.noDescription')}
      footer={
        <Button width="100%" colorScheme="teal" onClick={openBattleHistory}>
          {t('trainer.battleHistory')}
        </Button>
      }
    />
  );
}

function BattleHistoryCard({ entry }: { entry: BattleHistoryEntry }) {
  const endedAt = entry.endedAt ? new Date(entry.endedAt) : null;

  return (
    <Box bg="whiteAlpha.100" border="1px solid rgba(255,255,255,0.12)" p={3} borderRadius="8px">
      <HStack justify="space-between" align="start">
        <Box minW={0}>
          <Text fontWeight="800" noOfLines={1}>{localizeServerMessage(entry.result)}</Text>
          <Text color="gray.300" fontSize="sm" noOfLines={1}>Opponent: {entry.opponentName}</Text>
        </Box>
        <Badge colorScheme={entry.kind === 'trainer' ? 'red' : 'green'}>{entry.kind}</Badge>
      </HStack>
      <SimpleGrid mt={3} columns={2} spacing={2}>
        <Box>
          <Text fontSize="xs" color="gray.400">Winner</Text>
          <Text fontSize="sm">{entry.winnerName ?? 'No winner'}</Text>
        </Box>
        <Box>
          <Text fontSize="xs" color="gray.400">Loser</Text>
          <Text fontSize="sm">{entry.loserName ?? 'No loser'}</Text>
        </Box>
      </SimpleGrid>
      <Text mt={3} fontSize="xs" color="gray.400">
        {endedAt ? endedAt.toLocaleString() : 'Unknown date'}
      </Text>
      <Box mt={3} maxH="150px" overflowY="auto" bg="blackAlpha.300" borderRadius="6px" p={2}>
        {entry.log.slice(-15).map((line, index) => (
          <Text key={`${entry.id}-${index}`} fontSize="xs" color="gray.200">
            {line}
          </Text>
        ))}
      </Box>
    </Box>
  );
}

function BattleHistoryWindow() {
  const { user } = useAuth();
  const t = useT();
  const history = user?.battleHistory ?? [];

  return (
    <VStack align="stretch" spacing={3}>
      {history.map((entry) => <BattleHistoryCard key={entry.id} entry={entry} />)}
      {history.length === 0 ? <Text color="gray.400">{t('history.empty')}</Text> : null}
    </VStack>
  );
}

// CanaimaDex species data, proxied by server-poke.io from pokecraft-api
// (/dex/species/<essentialsId>.json — the API key never reaches the browser).
type DexSpecies = {
  pokemonId: string;
  dexNumber: number;
  name: string;
  category: string;
  growthRate: string;
  description?: string | null;
  types: string[];
  stats: {
    catchRate?: number;
    happiness?: number;
    genderRate?: string;
    baseExp?: number;
  } | null;
  foundOn: Array<{
    mapId: number;
    mapName: string | null;
    method: string;
    levelMin: number;
    levelMax: number;
  }>;
};

type DexLookup =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error' }
  | { status: 'loaded'; data: DexSpecies };

// Session cache so reopening stats windows doesn't refetch (null = 404).
const dexSpeciesCache = new Map<string, DexSpecies | null>();

function useCanaimaDex(essentialsId: string | undefined): [DexLookup, () => void] {
  const [attempt, setAttempt] = useState(0);
  const [lookup, setLookup] = useState<DexLookup>(() => {
    if (!essentialsId) {
      return { status: 'missing' };
    }
    const cached = dexSpeciesCache.get(essentialsId);
    if (cached === undefined) {
      return { status: 'loading' };
    }
    return cached === null ? { status: 'missing' } : { status: 'loaded', data: cached };
  });

  useEffect(() => {
    if (!essentialsId) {
      setLookup({ status: 'missing' });
      return;
    }

    const cached = dexSpeciesCache.get(essentialsId);
    if (cached !== undefined) {
      setLookup(cached === null ? { status: 'missing' } : { status: 'loaded', data: cached });
      return;
    }

    let cancelled = false;
    setLookup({ status: 'loading' });

    (async () => {
      try {
        const response = await fetch(
          `${getBackendBaseUrl()}/dex/species/${encodeURIComponent(essentialsId)}.json`
        );

        if (response.status === 404) {
          dexSpeciesCache.set(essentialsId, null);
          if (!cancelled) {
            setLookup({ status: 'missing' });
          }
          return;
        }
        if (!response.ok) {
          throw new Error(`dex species request failed with ${response.status}`);
        }

        const data = await response.json() as DexSpecies;
        dexSpeciesCache.set(essentialsId, data);
        if (!cancelled) {
          setLookup({ status: 'loaded', data });
        }
      } catch {
        if (!cancelled) {
          setLookup({ status: 'error' });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [essentialsId, attempt]);

  const retry = () => setAttempt((value) => value + 1);
  return [lookup, retry];
}

function PokemonStatsTab({
  pokemon,
  catalogEntry
}: {
  pokemon: PokemonSummary;
  catalogEntry: PokemonCatalogEntry | null;
}) {
  return (
    <VStack align="stretch" spacing={3}>
      <SimpleGrid columns={{ base: 2, sm: 3 }} spacing={3}>
        <PokemonStatTile label="Level" value={String(pokemon.level)} />
        <PokemonStatTile label="Experience Curve" value={pokemon.experienceCurve} />
        <PokemonStatTile label="Experience" value={`${pokemon.experience}/${pokemon.nextLevelExperience}`} />
        <PokemonStatTile label="HP" value={`${pokemon.hp}/${pokemon.maxHp}`} />
        <PokemonStatTile
          label="Attack"
          value={catalogEntry ? String(catalogEntry.profile.attack) : 'Unknown'}
        />
        <PokemonStatTile
          label="Defense"
          value={catalogEntry ? String(catalogEntry.profile.defense) : 'Unknown'}
        />
        <PokemonStatTile
          label="Sp. Attack"
          value={catalogEntry ? String(catalogEntry.profile.specialAttack) : 'Unknown'}
        />
        <PokemonStatTile
          label="Sp. Defense"
          value={catalogEntry ? String(catalogEntry.profile.specialDefense) : 'Unknown'}
        />
        <PokemonStatTile
          label="Speed"
          value={catalogEntry ? String(catalogEntry.profile.speed) : 'Unknown'}
        />
        <PokemonStatTile
          label="Equipo"
          value={
            [pokemon.heldItemName, pokemon.battleItemName, pokemon.appearanceItemName]
              .filter(Boolean)
              .join(', ') || 'Ninguno'
          }
        />
      </SimpleGrid>

      {!catalogEntry ? (
        <Text color="yellow.200" fontSize="sm">
          Extra stat art was not found in the local Venomon catalog, so this card is using the party data only.
        </Text>
      ) : null}
    </VStack>
  );
}

type EquipmentSlotSpec = {
  slot: EquipmentSlot;
  title: string;
  description: string;
  pickHint: string;
  emptyText: string;
};

const EQUIPMENT_SLOT_SPECS: EquipmentSlotSpec[] = [
  {
    slot: 'bonus',
    title: 'Bonificación',
    description: 'Otorga su bonificación pasiva mientras el venomon lo lleva en batalla.',
    pickHint: 'Elige un objeto equipable; su bonificación se aplica automáticamente en batalla.',
    emptyText: 'No tienes objetos de bonificación en la mochila.'
  },
  {
    slot: 'battle',
    title: 'Batalla',
    description: 'El venomon lo usa por sí mismo en batalla cuando se cumple su condición; se consume al usarse.',
    pickHint: 'Elige una baya u objeto de batalla; se usará automáticamente cuando haga falta.',
    emptyText: 'No tienes bayas ni objetos de batalla en la mochila.'
  },
  {
    slot: 'appearance',
    title: 'Apariencia',
    description: 'Cambia el aspecto del venomon mientras lo lleva equipado.',
    pickHint: 'Elige un objeto de apariencia válido para esta especie.',
    emptyText: 'No tienes objetos de apariencia válidos para este venomon.'
  }
];

function getEquippedSlotItem(pokemon: PokemonSummary, slot: EquipmentSlot) {
  if (slot === 'bonus') {
    return { id: pokemon.heldItemId, name: pokemon.heldItemName };
  }
  if (slot === 'battle') {
    return { id: pokemon.battleItemId, name: pokemon.battleItemName };
  }
  return { id: pokemon.appearanceItemId, name: pokemon.appearanceItemName };
}

/**
 * "Equipo" tab: the three equipment slots (bonus / battle-use / appearance).
 * Equips go through `inventory:hold-item` with an explicit slot and unequips
 * through `inventory:take-held-item`; the server validates the item really
 * belongs to the slot and returns the previous item to the bag.
 */
function PokemonEquipmentTab({ pokemon }: { pokemon: PokemonSummary }) {
  const { user, holdInventoryItem, takeHeldItem } = useAuth();
  const [pickerSlot, setPickerSlot] = useState<EquipmentSlot | null>(null);
  const speciesInternalId = getSpeciesInternalId(pokemon);

  const pickerSpec = pickerSlot
    ? EQUIPMENT_SLOT_SPECS.find((spec) => spec.slot === pickerSlot) ?? null
    : null;
  const pickerItems = pickerSlot
    ? (user?.inventory ?? []).filter((item) => isEquipableForSlot(item, pickerSlot, speciesInternalId))
    : [];

  if (pokemon.isEgg) {
    return <Text color="gray.300">Un huevo no puede llevar objetos.</Text>;
  }

  return (
    <VStack align="stretch" spacing={3}>
      {EQUIPMENT_SLOT_SPECS.map((spec) => {
        const equipped = getEquippedSlotItem(pokemon, spec.slot);
        const appearance =
          spec.slot === 'appearance' && equipped.id
            ? resolveAppearanceEffect(getItemInternalId({ id: equipped.id }), speciesInternalId)
            : null;

        return (
          <Box
            key={spec.slot}
            bg="whiteAlpha.100"
            border="1px solid rgba(255,255,255,0.12)"
            p={3}
            borderRadius="8px"
          >
            <HStack align="flex-start" justify="space-between" spacing={3}>
              <Box minW={0}>
                <HStack spacing={2}>
                  <Text fontSize="sm" fontWeight="800">{spec.title}</Text>
                  {equipped.name ? (
                    <Badge colorScheme="purple" noOfLines={1}>{equipped.name}</Badge>
                  ) : (
                    <Badge colorScheme="gray">Vacío</Badge>
                  )}
                  {appearance?.formName ? (
                    <Badge colorScheme="teal" noOfLines={1}>{appearance.formName}</Badge>
                  ) : null}
                  {appearance?.grantsMoveName ? (
                    <Badge colorScheme="cyan" noOfLines={1}>{`Otorga ${appearance.grantsMoveName}`}</Badge>
                  ) : null}
                </HStack>
                <Text mt={1} fontSize="xs" color="gray.400">{spec.description}</Text>
              </Box>
              <VStack spacing={1} flexShrink={0} align="stretch">
                <Button
                  size="xs"
                  colorScheme="teal"
                  variant="outline"
                  onClick={() => setPickerSlot(spec.slot)}
                >
                  {equipped.id ? 'Reemplazar' : 'Equipar'}
                </Button>
                {equipped.id ? (
                  <Button
                    size="xs"
                    variant="outline"
                    borderColor="whiteAlpha.400"
                    onClick={() => takeHeldItem({ pokemonId: pokemon.id, slot: spec.slot })}
                  >
                    Quitar
                  </Button>
                ) : null}
              </VStack>
            </HStack>
          </Box>
        );
      })}
      <Text color="gray.500" fontSize="xs">
        Los objetos equipados viajan con el venomon (intercambios incluidos). El objeto de batalla se
        pierde al consumirse.
      </Text>
      {pickerSlot && pickerSpec ? (
        <HeldItemSelectModal
          pokemon={pokemon}
          title={`Equipar — ${pickerSpec.title}`}
          hint={pickerSpec.pickHint}
          items={pickerItems}
          emptyText={pickerSpec.emptyText}
          currentItemName={getEquippedSlotItem(pokemon, pickerSlot).name}
          onSelect={(itemId) => {
            holdInventoryItem({ pokemonId: pokemon.id, itemId, slot: pickerSlot });
            setPickerSlot(null);
          }}
          onCancel={() => setPickerSlot(null)}
        />
      ) : null}
    </VStack>
  );
}

type AvailableMoveOption = {
  name: string;
  /** Learnset level the move unlocks at; null when only known from a missed battle prompt. */
  level: number | null;
  /** True when this move was offered in battle but the prompt was never answered. */
  pending: boolean;
};

/**
 * Known moves plus every move the venomon is entitled to at its current
 * level (learnset up to `level`, and any battle learn prompt that was missed
 * when the battle UI closed). Learning and forgetting go through the
 * server-validated `pokemon:learn-move` / `pokemon:forget-move` events.
 */
function PokemonMovesTab({
  pokemon,
  catalogEntry,
  onOpenWorldMap
}: {
  pokemon: PokemonSummary;
  catalogEntry: PokemonCatalogEntry | null;
  onOpenWorldMap: () => void;
}) {
  const { learnPokemonMove, forgetPokemonMove } = useAuth();
  // Move picked to learn while four moves are known — the player must choose
  // which known move it replaces before anything is sent to the server.
  const [replacingWith, setReplacingWith] = useState<string | null>(null);

  const knownMovesKey = pokemon.moves.join('|');
  useEffect(() => {
    setReplacingWith(null);
  }, [knownMovesKey, pokemon.id]);

  const availableMoves = useMemo<AvailableMoveOption[]>(() => {
    const taken = new Set(pokemon.moves.map((move) => move.toLowerCase()));
    const options: AvailableMoveOption[] = [];

    for (const moveName of pokemon.pendingMoveLearns ?? []) {
      const key = moveName.toLowerCase();
      if (!taken.has(key)) {
        taken.add(key);
        options.push({ name: moveName, level: null, pending: true });
      }
    }

    const learnable = (catalogEntry?.profile.skills ?? [])
      .filter((entry) => entry.level <= pokemon.level)
      .sort((a, b) => b.level - a.level);
    for (const entry of learnable) {
      const key = entry.skillName.toLowerCase();
      if (!taken.has(key)) {
        taken.add(key);
        options.push({ name: entry.skillName, level: entry.level, pending: false });
      }
    }

    return options;
  }, [catalogEntry, pokemon.level, pokemon.moves, pokemon.pendingMoveLearns]);

  const partyIsFull = pokemon.moves.length >= 4;

  const handleLearn = (moveName: string) => {
    if (partyIsFull) {
      setReplacingWith((current) => (current === moveName ? null : moveName));
      return;
    }
    learnPokemonMove({ pokemonId: pokemon.id, moveName });
  };

  return (
    <VStack align="stretch" spacing={4}>
      <Box>
        <Text fontSize="xs" color="gray.400" mb={2}>Known moves</Text>
        {pokemon.moves.length === 0 ? (
          <Text color="gray.400">No moves learned.</Text>
        ) : (
          <VStack align="stretch" spacing={2}>
            {pokemon.moves.map((move) => (
              <HStack
                key={move}
                justify="space-between"
                bg="whiteAlpha.100"
                border="1px solid rgba(255,255,255,0.12)"
                p={3}
                borderRadius="8px"
              >
                <Text fontWeight="700" fontSize="sm" noOfLines={1}>{move}</Text>
                <HStack spacing={2} flexShrink={0}>
                  {typeof pokemon.movePp?.[move] === 'number' ? (
                    <Badge colorScheme="teal">{pokemon.movePp[move]} PP</Badge>
                  ) : null}
                  {FLY_MOVE_NAMES.includes(move.trim().toLowerCase()) ? (
                    <Button size="xs" colorScheme="cyan" onClick={onOpenWorldMap}>
                      Use
                    </Button>
                  ) : null}
                  {replacingWith ? (
                    <Button
                      size="xs"
                      colorScheme="orange"
                      onClick={() => {
                        learnPokemonMove({
                          pokemonId: pokemon.id,
                          moveName: replacingWith,
                          replaceMoveName: move
                        });
                        setReplacingWith(null);
                      }}
                    >
                      Replace
                    </Button>
                  ) : (
                    <Button
                      size="xs"
                      variant="outline"
                      colorScheme="red"
                      isDisabled={pokemon.moves.length <= 1}
                      title={pokemon.moves.length <= 1 ? 'A venomon must keep at least one move.' : undefined}
                      onClick={() => forgetPokemonMove({ pokemonId: pokemon.id, moveName: move })}
                    >
                      Forget
                    </Button>
                  )}
                </HStack>
              </HStack>
            ))}
          </VStack>
        )}
        {replacingWith ? (
          <HStack mt={2} justify="space-between">
            <Text fontSize="xs" color="orange.200">
              {`Pick the move to replace with ${replacingWith}.`}
            </Text>
            <Button size="xs" variant="ghost" onClick={() => setReplacingWith(null)}>
              Cancel
            </Button>
          </HStack>
        ) : null}
      </Box>

      <Box>
        <Text fontSize="xs" color="gray.400" mb={2}>Available at this level</Text>
        {availableMoves.length === 0 ? (
          <Text color="gray.400" fontSize="sm">
            {catalogEntry
              ? 'Every move available at this level is already known.'
              : 'The move list for this venomon could not be loaded.'}
          </Text>
        ) : (
          <VStack align="stretch" spacing={2}>
            {availableMoves.map((option) => (
              <HStack
                key={option.name}
                justify="space-between"
                bg="whiteAlpha.100"
                border="1px solid rgba(255,255,255,0.12)"
                p={3}
                borderRadius="8px"
              >
                <HStack spacing={2} minW={0}>
                  <Text fontWeight="700" fontSize="sm" noOfLines={1}>{option.name}</Text>
                  {option.pending ? (
                    <Badge colorScheme="orange" flexShrink={0}>Missed in battle</Badge>
                  ) : option.level !== null ? (
                    <Badge colorScheme="purple" flexShrink={0}>Lv {option.level}</Badge>
                  ) : null}
                </HStack>
                <Button
                  size="xs"
                  colorScheme="teal"
                  variant={replacingWith === option.name ? 'solid' : 'outline'}
                  flexShrink={0}
                  onClick={() => handleLearn(option.name)}
                >
                  {partyIsFull ? (replacingWith === option.name ? 'Choosing...' : 'Learn...') : 'Learn'}
                </Button>
              </HStack>
            ))}
          </VStack>
        )}
        {partyIsFull && availableMoves.length > 0 && !replacingWith ? (
          <Text mt={2} fontSize="xs" color="gray.400">
            Four moves are known — learning a new one replaces a known move.
          </Text>
        ) : null}
      </Box>
    </VStack>
  );
}

function PokemonCanaimaDexTab({
  pokemon,
  catalogEntry
}: {
  pokemon: PokemonSummary;
  catalogEntry: PokemonCatalogEntry | null;
}) {
  const essentialsId = catalogEntry?.profile.essentialsId || undefined;
  const [lookup, retry] = useCanaimaDex(essentialsId);

  if (lookup.status === 'loading') {
    return (
      <HStack spacing={3} py={4} justify="center">
        <Spinner size="sm" />
        <Text color="gray.300" fontSize="sm">Consulting the CanaimaDex...</Text>
      </HStack>
    );
  }

  if (lookup.status === 'error') {
    return (
      <VStack align="stretch" spacing={3} py={2}>
        <Text color="gray.300" fontSize="sm">
          The CanaimaDex is unreachable right now. Check your connection and try again.
        </Text>
        <Button size="sm" alignSelf="start" onClick={retry}>Retry</Button>
      </VStack>
    );
  }

  // Even without a dex record, the local catalog often carries the entry text.
  const localDescription = catalogEntry?.profile.pokedex;

  if (lookup.status === 'missing') {
    return (
      <VStack align="stretch" spacing={3} py={2}>
        {localDescription ? <Text fontSize="sm">{localDescription}</Text> : null}
        <Text color="gray.400" fontSize="sm">
          {`No CanaimaDex record was found for ${getPokemonDisplayName(pokemon)}.`}
        </Text>
      </VStack>
    );
  }

  const dex = lookup.data;
  const description = dex.description || localDescription;

  return (
    <VStack align="stretch" spacing={3}>
      <HStack spacing={2} flexWrap="wrap">
        <Badge colorScheme="purple">No. {dex.dexNumber}</Badge>
        {dex.category ? <Badge>{dex.category}</Badge> : null}
        {dex.types.map((type) => <Badge key={type} colorScheme="cyan">{type}</Badge>)}
      </HStack>

      {description ? (
        <Box bg="whiteAlpha.100" border="1px solid rgba(255,255,255,0.12)" p={3} borderRadius="8px">
          <Text fontSize="sm">{description}</Text>
        </Box>
      ) : null}

      <SimpleGrid columns={{ base: 2, sm: 3 }} spacing={3}>
        <PokemonStatTile label="Growth Rate" value={dex.growthRate || 'Unknown'} />
        <PokemonStatTile
          label="Catch Rate"
          value={typeof dex.stats?.catchRate === 'number' ? String(dex.stats.catchRate) : 'Unknown'}
        />
        <PokemonStatTile
          label="Base Friendship"
          value={typeof dex.stats?.happiness === 'number' ? String(dex.stats.happiness) : 'Unknown'}
        />
      </SimpleGrid>

      <Box>
        <Text fontSize="xs" color="gray.400" mb={2}>Habitat</Text>
        {dex.foundOn.length === 0 ? (
          <Text color="gray.400" fontSize="sm">
            This venomon has not been spotted in the wild.
          </Text>
        ) : (
          <VStack align="stretch" spacing={2}>
            {dex.foundOn.map((spot) => (
              <HStack
                key={`${spot.mapId}-${spot.method}`}
                justify="space-between"
                bg="whiteAlpha.100"
                border="1px solid rgba(255,255,255,0.12)"
                p={3}
                borderRadius="8px"
              >
                <Box minW={0}>
                  <Text fontWeight="700" fontSize="sm" noOfLines={1}>
                    {spot.mapName ?? `Map #${spot.mapId}`}
                  </Text>
                  <Text color="gray.400" fontSize="xs">{spot.method}</Text>
                </Box>
                <Badge colorScheme="teal" flexShrink={0}>
                  {spot.levelMin === spot.levelMax
                    ? `Lv ${spot.levelMin}`
                    : `Lv ${spot.levelMin}-${spot.levelMax}`}
                </Badge>
              </HStack>
            ))}
          </VStack>
        )}
      </Box>
    </VStack>
  );
}

function PokemonStatsWindow({
  pokemon,
  catalogEntry,
  onOpenWorldMap
}: {
  pokemon: PokemonSummary;
  catalogEntry: PokemonCatalogEntry | null;
  onOpenWorldMap: () => void;
}) {
  const experienceProgress = pokemon.nextLevelExperience > 0
    ? Math.min((pokemon.experience / pokemon.nextLevelExperience) * 100, 100)
    : 0;

  return (
    <VStack align="stretch" spacing={4}>
      <HStack spacing={4} align="center">
        <Avatar
          name={getPokemonDisplayName(pokemon)}
          src={resolveServerAssetUrl(catalogEntry?.profile.iconImageSrc ?? '')}
          bg="whiteAlpha.200"
        />
        <Box minW={0}>
          <Text fontWeight="800" noOfLines={1}>{getPokemonDisplayName(pokemon)}</Text>
          <Text color="gray.300" fontSize="sm" noOfLines={1}>
            {pokemon.nickname ? `Species: ${pokemon.name}` : pokemon.name}
          </Text>
        </Box>
      </HStack>
      <Box
        p={4}
        borderRadius="10px"
        bg="linear-gradient(135deg, rgba(20, 184, 166, 0.18) 0%, rgba(59, 130, 246, 0.12) 100%)"
        border="1px solid rgba(255,255,255,0.1)"
      >
        <HStack align="center" spacing={4}>
          {catalogEntry?.profile.frontImageSrc ? (
            <Image
              src={resolveServerAssetUrl(catalogEntry.profile.frontImageSrc)}
              alt={pokemon.name}
              boxSize="88px"
              objectFit="contain"
              style={{ imageRendering: 'pixelated' }}
              flexShrink={0}
            />
          ) : (
            <Avatar
              name={pokemon.name}
              src={resolveServerAssetUrl(catalogEntry?.profile.iconImageSrc ?? '')}
              size="xl"
              bg="whiteAlpha.200"
              flexShrink={0}
            />
          )}
          <Box minW={0} flex="1">
            <HStack spacing={2} flexWrap="wrap">
              <Badge colorScheme="teal">Lv {pokemon.level}</Badge>
              <GenderMark gender={pokemon.gender} size="md" />
              {pokemon.types.map((type) => <Badge key={type}>{type}</Badge>)}
            </HStack>
            <Text mt={3} fontSize="sm">HP {pokemon.hp}/{pokemon.maxHp}</Text>
            <Progress
              value={pokemon.maxHp > 0 ? (pokemon.hp / pokemon.maxHp) * 100 : 0}
              colorScheme="green"
              size="sm"
              borderRadius="8px"
            />
            <Text mt={3} fontSize="sm">EXP {pokemon.experience}/{pokemon.nextLevelExperience}</Text>
            <Progress value={experienceProgress} colorScheme="teal" size="sm" borderRadius="8px" />
          </Box>
        </HStack>
      </Box>

      <Tabs variant="soft-rounded" colorScheme="teal" size="sm" isLazy>
        <TabList gap={1}>
          <Tab color="gray.300">Stats</Tab>
          <Tab color="gray.300">Equipo</Tab>
          <Tab color="gray.300">Moves</Tab>
          <Tab color="gray.300">CanaimaDex</Tab>
        </TabList>
        <TabPanels>
          <TabPanel px={0} pb={0}>
            <PokemonStatsTab pokemon={pokemon} catalogEntry={catalogEntry} />
          </TabPanel>
          <TabPanel px={0} pb={0}>
            <PokemonEquipmentTab pokemon={pokemon} />
          </TabPanel>
          <TabPanel px={0} pb={0}>
            <PokemonMovesTab pokemon={pokemon} catalogEntry={catalogEntry} onOpenWorldMap={onOpenWorldMap} />
          </TabPanel>
          <TabPanel px={0} pb={0}>
            <PokemonCanaimaDexTab pokemon={pokemon} catalogEntry={catalogEntry} />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </VStack>
  );
}

/**
 * Small picker for choosing an item from the bag to hand to a venomon —
 * replaces the old numbered window.prompt flow for berries and also powers
 * the "Equip Item" flow for battle-bonus hold items.
 */
function HeldItemSelectModal({
  pokemon,
  title,
  hint,
  items,
  emptyText,
  currentItemName,
  onSelect,
  onCancel
}: {
  pokemon: PokemonSummary;
  title: string;
  hint: string;
  items: InventoryItem[];
  emptyText: string;
  /** Item currently occupying the slot being filled (returns to the bag). */
  currentItemName?: string | null;
  onSelect: (itemId: string) => void;
  onCancel: () => void;
}) {
  return (
    <Modal isOpen onClose={onCancel} isCentered size="sm" scrollBehavior="inside">
      <ModalOverlay zIndex={UX_LAYER.SYSTEM_MODAL} />
      <ModalContent
        bg="#1f2937"
        color="white"
        onClick={stopUxEvent}
        containerProps={{ zIndex: UX_LAYER.SYSTEM_MODAL }}
      >
        <ModalHeader>{`${title} — ${getPokemonDisplayName(pokemon)}`}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack align="stretch" spacing={2}>
            <Text color="gray.400" fontSize="xs">{hint}</Text>
            {currentItemName ? (
              <Text color="purple.200" fontSize="xs">
                {`Lleva ${currentItemName} — volverá a tu mochila.`}
              </Text>
            ) : null}
            {items.length === 0 ? (
              <Text color="gray.300">{emptyText}</Text>
            ) : (
              items.map((item) => (
                <Button
                  key={item.id}
                  variant="outline"
                  borderColor="whiteAlpha.300"
                  justifyContent="space-between"
                  whiteSpace="normal"
                  h="auto"
                  py={2}
                  onClick={() => onSelect(item.id)}
                >
                  <Box textAlign="left" minW={0}>
                    <Text fontSize="sm" fontWeight="700" noOfLines={1}>{item.name}</Text>
                    {item.description ? (
                      <Text fontSize="xs" color="gray.400" fontWeight="400" noOfLines={2}>
                        {item.description}
                      </Text>
                    ) : null}
                  </Box>
                  <Badge ml={2} flexShrink={0}>x{item.quantity}</Badge>
                </Button>
              ))
            )}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button variant="outline" borderColor="whiteAlpha.400" onClick={onCancel}>
            Cancel
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

function PokemonCard({
  pokemon,
  catalogEntry,
  partyIndex,
  partySize,
  onOpenStats,
  onMoveInParty,
  onSetLeader,
  onGiveBerry,
  onEquipItem,
  onOpenWorldMap,
  followerEnabled,
  onToggleFollower,
  onLeaveHere
}: {
  pokemon: PokemonSummary;
  catalogEntry: PokemonCatalogEntry | null;
  partyIndex: number;
  partySize: number;
  onOpenStats: (pokemonId: string) => void;
  onMoveInParty: (partyIndex: number, direction: -1 | 1) => void;
  onSetLeader: (partyIndex: number) => void;
  onGiveBerry: (pokemonId: string) => void;
  onEquipItem: (pokemonId: string) => void;
  onOpenWorldMap: () => void;
  followerEnabled: boolean;
  onToggleFollower: () => void;
  /** Inside a house: leave this venomon living there (it leaves the party). */
  onLeaveHere?: () => void;
}) {
  const { namePokemon, takeHeldItem } = useAuth();
  const { socket } = useContext(AppContext);
  const t = useT();

  // Field moves this Venomon knows (Surf, Buceo, Vuelo...). Every entry
  // routes into the shared server-validated field-action rail; the server
  // rejects with a specific message when the environment doesn't allow it.
  const fieldMoves = fieldMovesForPokemon(pokemon.moves);
  const handleFieldMove = (action: FieldMoveAction) => {
    if (action.kind === 'open-world-map') {
      onOpenWorldMap();
      return;
    }
    if (action.kind === 'interact-front') {
      window.dispatchEvent(new CustomEvent('pokecraft:interact-front'));
      return;
    }
    if (action.socketEvent) {
      socket.emit(action.socketEvent);
    }
  };

  const handleTakeHeldItem = () => {
    takeHeldItem({ pokemonId: pokemon.id });
  };

  const handleSelectName = () => {
    const value = window.prompt(`Select a name for ${pokemon.name}. Letters only, no spaces, max 10 characters.`);
    if (value === null) {
      return;
    }

    const nickname = value.trim();
    const validationMessage = validatePokemonNickname(nickname);
    if (validationMessage) {
      window.alert(validationMessage);
      return;
    }

    namePokemon({ pokemonId: pokemon.id, nickname });
  };

  // An egg hides its species entirely: no stats, no moves, no rename — just a
  // "Huevo" and a flavour hint about how close it is to hatching. It hatches
  // automatically as the player walks (server-driven).
  if (pokemon.isEgg) {
    const remaining = pokemon.eggStepsToHatch ?? Number.POSITIVE_INFINITY;
    const hatchHint =
      remaining <= 60
        ? '¡Hace ruidos! Parece que va a eclosionar pronto...'
        : remaining <= 200
          ? 'Se mueve de vez en cuando. Sigue caminando con él.'
          : 'Parece que aún tardará en eclosionar. ¡Camina mucho con él!';
    return (
      <Box bg="whiteAlpha.100" border="1px solid rgba(255,255,255,0.12)" p={3} borderRadius="8px">
        <HStack justify="space-between" align="start" spacing={3}>
          <HStack spacing={3} minW={0} align="center">
            <Image
              boxSize="40px"
              objectFit="contain"
              alt="Huevo"
              src={resolveServerAssetUrl(EGG_ICON_SRC)}
              flexShrink={0}
            />
            <Box minW={0}>
              <Text fontWeight="800" noOfLines={1}>Huevo</Text>
              <Text color="gray.400" fontSize="xs">¿? / Especie desconocida</Text>
            </Box>
          </HStack>
          {partyIndex === 0 ? <Badge colorScheme="orange">{t('party.lead')}</Badge> : null}
        </HStack>
        <Text mt={3} fontSize="sm" color="gray.300" fontStyle="italic">{hatchHint}</Text>
      </Box>
    );
  }

  return (
    <Box bg="whiteAlpha.100" border="1px solid rgba(255,255,255,0.12)" p={3} borderRadius="8px">
      <HStack justify="space-between" align="start" spacing={3}>
        <HStack spacing={3} minW={0} align="start">
          <Avatar
            size="sm"
            name={pokemon.name}
            src={resolveServerAssetUrl(catalogEntry?.profile.iconImageSrc ?? '')}
            bg="whiteAlpha.200"
            flexShrink={0}
          />
          <Box minW={0}>
            <HStack spacing={0} align="center">
              <Text fontWeight="800" noOfLines={1}>{getPokemonDisplayName(pokemon)}</Text>
              <GenderMark gender={pokemon.gender} />
            </HStack>
            {pokemon.nickname ? <Text color="gray.400" fontSize="xs">Real name: {pokemon.name}</Text> : null}
          </Box>
        </HStack>
        <HStack spacing={2} align="start">
          {partyIndex === 0 ? <Badge colorScheme="orange">{t('party.lead')}</Badge> : null}
          <Badge colorScheme="teal">Lv {pokemon.level}</Badge>
          <Menu placement="bottom-end">
            <MenuButton
              as={IconButton}
              aria-label={`Open options for ${getPokemonDisplayName(pokemon)}`}
              size="xs"
              variant="ghost"
              color="white"
              icon={<MoreActionsIcon />}
            />
            <MenuList
          bg="rgba(17, 24, 39, 0.97)"
          color="white"
          borderColor="rgba(255, 255, 255, 0.16)"
          sx={{
            ".chakra-menu__menuitem": {
              bg: "transparent",
              _hover: { bg: "whiteAlpha.200" },
              _focus: { bg: "whiteAlpha.200" },
            },
          }}
        >
              <MenuItem onClick={() => onOpenStats(pokemon.id)}>Stats</MenuItem>
              <MenuItem onClick={handleSelectName}>{pokemon.nickname ? 'Rename' : 'Select Name'}</MenuItem>
              <MenuItem isDisabled={partyIndex === 0} onClick={() => onSetLeader(partyIndex)}>
                Set as Leader
              </MenuItem>
              {partyIndex === 0 ? (
                // Only the leader walks the map: the follower option lives on it.
                <MenuItem onClick={onToggleFollower}>
                  {followerEnabled ? t('party.followerDisable') : t('party.followerEnable')}
                </MenuItem>
              ) : null}
              {onLeaveHere ? (
                // Inside a house: the venomon moves out of the party and lives there.
                <MenuItem onClick={onLeaveHere} data-party-leave-here={pokemon.id} title={t('party.leaveHereHint')}>
                  🐾 {t('party.leaveHere')}
                </MenuItem>
              ) : null}
              <MenuItem isDisabled={partyIndex === 0} onClick={() => onMoveInParty(partyIndex, -1)}>
                Move Up
              </MenuItem>
              <MenuItem
                isDisabled={partyIndex >= partySize - 1}
                onClick={() => onMoveInParty(partyIndex, 1)}
              >
                Move Down
              </MenuItem>
              <MenuItem onClick={() => onGiveBerry(pokemon.id)}>
                {pokemon.heldItemName ? 'Swap Held Berry' : 'Give Berry to Hold'}
              </MenuItem>
              <MenuItem onClick={() => onEquipItem(pokemon.id)}>Equip Item</MenuItem>
              {pokemon.heldItemName ? (
                <MenuItem onClick={handleTakeHeldItem}>Take Held Item</MenuItem>
              ) : null}
              {fieldMoves.map((action) => (
                <MenuItem key={action.key} onClick={() => handleFieldMove(action)}>
                  {`Usar ${action.label}`}
                </MenuItem>
              ))}
            </MenuList>
          </Menu>
        </HStack>
      </HStack>
      <HStack mt={2} flexWrap="wrap">
        {pokemon.types.map((type) => <Badge key={type}>{type}</Badge>)}
        {[pokemon.heldItemName, pokemon.battleItemName, pokemon.appearanceItemName]
          .filter(Boolean)
          .map((itemName) => (
            <Badge key={itemName} colorScheme="purple">Holding: {itemName}</Badge>
          ))}
      </HStack>
      <Text mt={3} fontSize="sm">HP {pokemon.hp}/{pokemon.maxHp}</Text>
      <Progress value={(pokemon.hp / pokemon.maxHp) * 100} colorScheme="green" size="sm" borderRadius="8px" />
      <Text mt={3} fontSize="sm">EXP {pokemon.experience}/{pokemon.nextLevelExperience}</Text>
      <Progress
        value={pokemon.nextLevelExperience > 0 ? Math.min((pokemon.experience / pokemon.nextLevelExperience) * 100, 100) : 0}
        colorScheme="teal"
        size="sm"
        borderRadius="8px"
      />
      <Text mt={3} fontSize="xs" color="gray.400">{t('party.moves')}</Text>
      {/* One line keeps every card the same height so the whole team fits
          on screen; the full move list lives in the Stats window. */}
      <Text fontSize="sm" noOfLines={1}>
        {pokemon.moves
          .map((move) => typeof pokemon.movePp?.[move] === 'number' ? `${move} (${pokemon.movePp[move]} PP)` : move)
          .join(', ') || t('party.noMoves')}
      </Text>
    </Box>
  );
}

function PokemonsWindow({
  party,
  pokemonCatalog,
  onOpenStats,
  onOpenWorldMap
}: {
  party: PokemonSummary[];
  pokemonCatalog: Map<string, PokemonCatalogEntry>;
  onOpenStats: (pokemonId: string) => void;
  onOpenWorldMap: () => void;
}) {
  const { user, reorderPokemonParty, holdInventoryItem, setFollowerEnabled, leavePetInHouse } = useAuth();
  const t = useT();
  const [itemPicker, setItemPicker] = useState<{ pokemonId: string; kind: 'berry' | 'equip' } | null>(null);
  const followerEnabled = user?.followerEnabled !== false;
  // "Leave it living here" only shows while standing inside a house instance
  // (any house: pets may live in other players' homes).
  const { players: worldPlayers, myplayer: myPlayerId } = useContext(AppContext);
  const myMapId =
    (Object.values(worldPlayers ?? {}).find((player: any) => player?.playerId === myPlayerId) as any)?.currentMapId ?? null;
  const insideHouse = Boolean(useHouse(myMapId));

  const handleMoveInParty = (partyIndex: number, direction: -1 | 1) => {
    const targetIndex = partyIndex + direction;
    if (targetIndex < 0 || targetIndex >= party.length) {
      return;
    }

    const order = party.map((pokemon) => pokemon.id);
    [order[partyIndex], order[targetIndex]] = [order[targetIndex], order[partyIndex]];
    reorderPokemonParty({ order });
  };

  const handleSetLeader = (partyIndex: number) => {
    if (partyIndex <= 0 || partyIndex >= party.length) {
      return;
    }

    const order = party.map((pokemon) => pokemon.id);
    const [leader] = order.splice(partyIndex, 1);
    reorderPokemonParty({ order: [leader, ...order] });
  };

  const pickerPokemon = itemPicker
    ? party.find((pokemon) => pokemon.id === itemPicker.pokemonId) ?? null
    : null;
  const pickerItems = !itemPicker
    ? []
    : (user?.inventory ?? []).filter((item) =>
        itemPicker.kind === 'berry'
          ? item.category === 'berries' && item.quantity > 0
          : isEquipableBonusItem(item)
      );

  const handlePickItem = (itemId: string) => {
    if (itemPicker) {
      holdInventoryItem({ pokemonId: itemPicker.pokemonId, itemId });
    }
    setItemPicker(null);
  };

  return (
    <VStack align="stretch" spacing={3}>
      <Text color="gray.300">{t('party.onHand')} {party.length}/6</Text>
      <Text color="gray.500" fontSize="xs">
        {t('party.orderHint')}
      </Text>
      <Grid templateColumns={{ base: '1fr', sm: '1fr 1fr', lg: '1fr 1fr 1fr' }} gap={3}>
        {party.map((pokemon, index) => (
          <PokemonCard
            key={pokemon.id}
            pokemon={pokemon}
            catalogEntry={resolvePokemonCatalogEntry(pokemon, pokemonCatalog)}
            partyIndex={index}
            partySize={party.length}
            onOpenStats={onOpenStats}
            onMoveInParty={handleMoveInParty}
            onSetLeader={handleSetLeader}
            onGiveBerry={(pokemonId) => setItemPicker({ pokemonId, kind: 'berry' })}
            onEquipItem={(pokemonId) => setItemPicker({ pokemonId, kind: 'equip' })}
            onOpenWorldMap={onOpenWorldMap}
            followerEnabled={followerEnabled}
            onToggleFollower={() => setFollowerEnabled({ enabled: !followerEnabled })}
            onLeaveHere={insideHouse ? () => leavePetInHouse({ pokemonId: pokemon.id }) : undefined}
          />
        ))}
      </Grid>
      {party.length === 0 ? <Text color="gray.400">{t('party.empty')}</Text> : null}
      {itemPicker && pickerPokemon ? (
        <HeldItemSelectModal
          pokemon={pickerPokemon}
          title={itemPicker.kind === 'berry' ? 'Give Berry to Hold' : 'Equip Item'}
          hint={
            itemPicker.kind === 'berry'
              ? 'The berry is used automatically during battle when its condition is met.'
              : 'The equipped item grants its bonus while this venomon holds it in battle.'
          }
          items={pickerItems}
          emptyText={
            itemPicker.kind === 'berry'
              ? 'You do not have any berries to give.'
              : 'You do not have any equipable items.'
          }
          currentItemName={
            itemPicker.kind === 'berry' ? pickerPokemon.battleItemName : pickerPokemon.heldItemName
          }
          onSelect={handlePickItem}
          onCancel={() => setItemPicker(null)}
        />
      ) : null}
    </VStack>
  );
}

function PokemonStatsFallback({ pokemonId }: { pokemonId: string }) {
  return (
    <VStack align="stretch" spacing={3}>
      <Text color="gray.300">
        Venomon `{pokemonId}` is no longer in your party, so this stats window cannot be updated.
      </Text>
      <Text color="gray.500" fontSize="sm">
        You can close this window or reopen the Venomons list to inspect a different party member.
      </Text>
    </VStack>
  );
}

/**
 * 🏠 (house settings) and 🐾 (venomons at home) buttons beside the
 * notification bell. The house button only appears inside one's own house;
 * the pets button inside one's own house or in another's house where one of
 * the player's venomons lives.
 */
function HouseHeaderButtons() {
  const t = useT();
  const { user } = useAuth();
  const { players, myplayer } = useContext(AppContext);
  const myMapId =
    (Object.values(players ?? {}).find((player: any) => player?.playerId === myplayer) as any)?.currentMapId ?? null;
  const house = useHouse(myMapId);
  const { pets } = useHousePets(myMapId);
  if (!house) return null;
  const myCharacterId = user?.characterId ?? null;
  const showHouse = house.isOwner;
  const showPets = house.isOwner || pets.some((pet) => myCharacterId !== null && pet.ownerCharacterId === myCharacterId);
  if (!showHouse && !showPets) return null;
  return (
    <>
      {showHouse ? (
        <IconButton
          aria-label={t('house.action.settings')}
          title={t('house.action.settings')}
          icon={<Text as="span" fontSize="18px" lineHeight={1}>🏠</Text>}
          colorScheme="teal"
          variant="solid"
          boxShadow="lg"
          data-house-settings-button="1"
          onClick={() => window.dispatchEvent(new CustomEvent(HOUSE_MENU_EVENT, { detail: {} }))}
        />
      ) : null}
      {showPets ? (
        <IconButton
          aria-label={t('house.action.pets')}
          title={t('house.action.pets')}
          icon={<Text as="span" fontSize="18px" lineHeight={1}>🐾</Text>}
          colorScheme="pink"
          variant="solid"
          boxShadow="lg"
          data-house-pets-button="1"
          onClick={() => window.dispatchEvent(new CustomEvent(PET_MENU_EVENT, { detail: {} }))}
        />
      ) : null}
    </>
  );
}

const AccountMenu = () => {
  const toast = useToast();
  const t = useT();
  const { hasPermission, logout, user } = useAuth();
  const social = useSocial();
  const pokemonCatalog = usePokemonCatalog();
  const party = (user?.pokemonParty ?? []).slice(0, 6);
  const [openWindows, setOpenWindows] = useState<OpenWindowId[]>([]);
  const [positions, setPositions] = useState<Record<string, WindowPosition>>(() => loadStoredPositions());
  const [dragEnabled, setDragEnabledState] = useState(() => window.localStorage.getItem(DRAG_SETTING_KEY) !== '0');
  // Compact (touch) screens swap the corner dropdown for a centered,
  // scrollable panel — the dropdown overflows small viewports and its
  // bottom entries become unreachable.
  const compact = useCompactUx();
  const [compactMenuOpen, setCompactMenuOpen] = useState(false);

  // The touch pad's "Open Menu" face button (and the same physical-gamepad
  // action) synthesises an 'm' keydown (gamepadConfig.ts) — toggle the
  // compact panel from it so the menu is reachable without a precise tap on
  // the small corner button.
  useEffect(() => {
    if (!compact) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'm' || event.repeat || isTextInputFocused()) {
        return;
      }
      setCompactMenuOpen((current) => !current);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [compact]);

  const orderedWindows = useMemo(() => openWindows, [openWindows]);

  const openWindow = (windowKey: OpenWindowId) => {
    setOpenWindows((current) =>
      current.includes(windowKey)
        ? [...current.filter((item) => item !== windowKey), windowKey]
        : [...current, windowKey]
    );
  };

  const closeWindow = (windowKey: OpenWindowId) => {
    setOpenWindows((current) => current.filter((item) => item !== windowKey));
  };

  const focusWindow = (windowKey: OpenWindowId) => {
    setOpenWindows((current) => {
      if (!current.includes(windowKey) || current[current.length - 1] === windowKey) {
        return current;
      }

      return [...current.filter((item) => item !== windowKey), windowKey];
    });
  };

  const moveWindow = (windowKey: OpenWindowId, position: WindowPosition) => {
    setPositions((current) => {
      const next = { ...current, [windowKey]: position };
      persistWindowPositions(next);
      return next;
    });
  };

  const openPokemonStatsWindow = (pokemonId: string) => {
    const windowId = createPokemonStatsWindowId(pokemonId);

    setPositions((current) => {
      if (current[windowId]) {
        return current;
      }

      const statsWindowCount = openWindows.filter(isPokemonStatsWindowId).length;
      const next = {
        ...current,
        [windowId]: {
          x: Math.max(
            8,
            Math.min(
              POKEMON_STATS_WINDOW_POSITION.x + (statsWindowCount * POKEMON_STATS_WINDOW_OFFSET),
              Math.max(8, window.innerWidth - 780)
            )
          ),
          y: Math.max(
            8,
            Math.min(
              POKEMON_STATS_WINDOW_POSITION.y + (statsWindowCount * POKEMON_STATS_WINDOW_OFFSET),
              Math.max(8, window.innerHeight - 180)
            )
          )
        }
      };

      return next;
    });

    openWindow(windowId);
  };

  const setDragEnabled = (value: boolean) => {
    setDragEnabledState(value);
    try {
      window.localStorage.setItem(DRAG_SETTING_KEY, value ? '1' : '0');
    } catch {
      // Storage full/unavailable — the toggle still applies for this session.
    }
  };

  const resetPositions = () => {
    setPositions(DEFAULT_POSITIONS);
    persistWindowPositions(DEFAULT_POSITIONS);
    toast({ title: t('settings.positionsReset'), status: 'success', duration: 2000, position: 'top' });
  };

  useEffect(() => {
    const partyIds = new Set(party.map((pokemon) => pokemon.id));

    setOpenWindows((current) => {
      const next = current.filter((windowId) => (
        !isPokemonStatsWindowId(windowId) || partyIds.has(getPokemonIdFromStatsWindow(windowId))
      ));

      return next.length === current.length ? current : next;
    });
  }, [party]);

  // A new private chat (created here or joined via invitation) opens its own
  // window; explicit re-focus requests (Friends -> Private Chat) do too.
  useEffect(() => {
    if (!social.focusChat) {
      return;
    }
    const windowId = createPrivateChatWindowId(social.focusChat.chatId);
    setPositions((current) => {
      if (current[windowId]) {
        return current;
      }
      const chatWindowCount = openWindows.filter(isPrivateChatWindowId).length;
      return {
        ...current,
        [windowId]: {
          x: Math.max(8, Math.min(180 + chatWindowCount * POKEMON_STATS_WINDOW_OFFSET, Math.max(8, window.innerWidth - 460))),
          y: Math.max(8, Math.min(140 + chatWindowCount * POKEMON_STATS_WINDOW_OFFSET, Math.max(8, window.innerHeight - 260)))
        }
      };
    });
    openWindow(windowId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [social.focusChat?.nonce]);

  // Close chat windows whose conversation ended (left / disposed).
  useEffect(() => {
    setOpenWindows((current) => {
      const next = current.filter((windowId) => (
        !isPrivateChatWindowId(windowId) || Boolean(social.privateChats[getChatIdFromWindow(windowId)])
      ));
      return next.length === current.length ? current : next;
    });
  }, [social.privateChats]);

  const getWindowTitle = (windowKey: OpenWindowId) => {
    if (isPrivateChatWindowId(windowKey)) {
      const chat = social.privateChats[getChatIdFromWindow(windowKey)];
      const others = (chat?.members ?? []).filter((member) => member.userId !== social.myUserId);
      return others.length > 0
        ? `${t('chat.privateChat')}: ${others.map((member) => member.username).join(', ')}`
        : t('chat.privateChat');
    }

    if (!isPokemonStatsWindowId(windowKey)) {
      return t(WINDOW_TITLE_KEYS[windowKey]);
    }

    const pokemon = party.find((entry) => entry.id === getPokemonIdFromStatsWindow(windowKey));
    return pokemon ? `${getPokemonDisplayName(pokemon)} ${t('menu.statsSuffix')}` : t('menu.pokemonStats');
  };

  const getWindowDesktopWidth = (windowKey: OpenWindowId) => {
    if (isPokemonStatsWindowId(windowKey)) {
      return '760px';
    }

    if (isPrivateChatWindowId(windowKey)) {
      return '420px';
    }

    // Wide enough for a 3-column party grid so the whole team fits on screen
    // without scrolling on medium/large displays.
    if (windowKey === 'pokemons') {
      return '1020px';
    }

    if (windowKey === 'tradeHistory') {
      return '620px';
    }

    return windowKey === 'map' ? '540px' : '460px';
  };

  const renderWindow = (windowKey: OpenWindowId) => {
    if (isPrivateChatWindowId(windowKey)) {
      return <PrivateChatWindow chatId={getChatIdFromWindow(windowKey)} />;
    }

    if (windowKey === 'friends') {
      return <FriendsWindow />;
    }

    if (isPokemonStatsWindowId(windowKey)) {
      const pokemonId = getPokemonIdFromStatsWindow(windowKey);
      const pokemon = party.find((entry) => entry.id === pokemonId) ?? null;

      if (!pokemon) {
        return <PokemonStatsFallback pokemonId={pokemonId} />;
      }

      return (
        <PokemonStatsWindow
          pokemon={pokemon}
          catalogEntry={resolvePokemonCatalogEntry(pokemon, pokemonCatalog)}
          onOpenWorldMap={() => openWindow('map')}
        />
      );
    }

    if (windowKey === 'account') {
      return <AccountWindow />;
    }

    if (windowKey === 'characters') {
      return <CharactersWindow />;
    }

    if (windowKey === 'settings') {
      return (
        <SettingsWindow
          dragEnabled={dragEnabled}
          setDragEnabled={setDragEnabled}
          resetPositions={resetPositions}
        />
      );
    }

    if (windowKey === 'bag') {
      return <BagWindow onOpenWorldMap={() => openWindow('map')}  onRequestClose={() => closeWindow('bag')} />;
    }

    if (windowKey === 'pokemons') {
      return (
        <PokemonsWindow
          party={party}
          pokemonCatalog={pokemonCatalog}
          onOpenStats={openPokemonStatsWindow}
          onOpenWorldMap={() => openWindow('map')}
        />
      );
    }

    if (windowKey === 'map') {
      return <WorldMapWindow onRequestClose={() => closeWindow('map')} />;
    }

    if (windowKey === 'battleHistory') {
      return <BattleHistoryWindow />;
    }

    if (windowKey === 'tradeHistory') {
      return <TradeHistoryWindow />;
    }

    return <TrainerCardWindow openBattleHistory={() => openWindow('battleHistory')} />;
  };

  // Single source for the menu entries — rendered as a dropdown on desktop
  // and as the centered compact panel on touch screens.
  const menuEntries: Array<{
    key: string;
    label: ReactNode;
    action?: () => void;
    to?: string;
    color?: string;
  }> = [
    { key: 'account', label: t('menu.account'), action: () => openWindow('account') },
    { key: 'characters', label: t('menu.characters'), action: () => openWindow('characters') },
    { key: 'settings', label: t('menu.settings'), action: () => openWindow('settings') },
    { key: 'bag', label: t('menu.bag'), action: () => openWindow('bag') },
    { key: 'pokemons', label: t('menu.pokemons'), action: () => openWindow('pokemons') },
    { key: 'map', label: t('menu.map'), action: () => openWindow('map') },
    { key: 'trainerCard', label: t('menu.trainerCard'), action: () => openWindow('trainerCard') },
    {
      key: 'friends',
      label: (
        <>
          {t('menu.friends')}
          {social.incoming.length > 0 ? (
            <Badge ml={2} borderRadius="full" colorScheme="red" variant="solid" fontSize="0.7em">
              {social.incoming.length}
            </Badge>
          ) : null}
        </>
      ),
      action: () => openWindow('friends')
    },
    { key: 'battleHistory', label: t('menu.battleHistory'), action: () => openWindow('battleHistory') },
    { key: 'tradeHistory', label: t('menu.tradeHistory'), action: () => openWindow('tradeHistory') },
    ...(hasPermission('designer.access')
      ? [{ key: 'designer', label: t('menu.designer'), to: '/designer' }]
      : []),
    ...(hasPermission('moderator.access')
      ? [{ key: 'moderator', label: t('menu.moderator'), to: '/moderator' }]
      : []),
    ...(hasPermission('admin.access')
      ? [{ key: 'admin', label: t('menu.admin'), to: '/admin' }]
      : []),
    { key: 'logout', label: t('menu.logout'), action: logout, color: 'red.300' }
  ];

  return (
    <Box
      position="fixed"
      top={{ base: 4, md: 6 }}
      right={{ base: 4, md: 6 }}
      // This Box is the stacking context for the whole game system interface
      // (menu button, notifications bell and every draggable window), so its
      // value — not the windows' own z-indexes — is what ranks the system UX
      // against the NPC dialog overlays, which portal to <body>. It sits above
      // them so bag/party/map/settings stay usable mid-conversation. See
      // ../layers.ts for the full stack.
      zIndex={UX_LAYER.SYSTEM_UX}
      onClick={stopUxEvent}
      onMouseDown={stopUxEvent}
      onPointerDown={stopUxEvent}
      data-game-ux="true"
    >
      <HStack spacing={2} align="flex-start">
      <NotificationsBell />
      <HouseHeaderButtons />
      {compact ? (
        <Button
          colorScheme="teal"
          variant="solid"
          boxShadow="lg"
          onClick={() => setCompactMenuOpen((current) => !current)}
        >
          {t('menu.menu')}
          <Text as="span" ml={2}>v</Text>
        </Button>
      ) : (
      <Menu>
        <MenuButton as={Button} colorScheme="teal" variant="solid" boxShadow="lg">
          <Text as="span" display={{ base: 'none', sm: 'inline' }}>
            {user?.characterName || user?.username || 'Account'}
          </Text>
          <Text as="span" display={{ base: 'inline', sm: 'none' }}>
            {t('menu.menu')}
          </Text>
          <Text as="span" ml={2}>v</Text>
        </MenuButton>
        <MenuList
          bg="rgba(17, 24, 39, 0.97)"
          color="white"
          borderColor="rgba(255, 255, 255, 0.16)"
          sx={{
            ".chakra-menu__menuitem": {
              bg: "transparent",
              _hover: { bg: "whiteAlpha.200" },
              _focus: { bg: "whiteAlpha.200" },
            },
          }}
        >
          {menuEntries.map((entry) => (
            entry.to ? (
              <MenuItem key={entry.key} as={RouterLink} to={entry.to}>{entry.label}</MenuItem>
            ) : (
              <MenuItem key={entry.key} color={entry.color} onClick={entry.action}>
                {entry.label}
              </MenuItem>
            )
          ))}
        </MenuList>
      </Menu>
      )}
      </HStack>
      {compact && compactMenuOpen ? (
        <>
          {/* Backdrop + centered panel. z-indexes are local to this fixed
              container's stacking context (SYSTEM_UX), so 4000/4001 only
              need to beat the windows (3600+) and the menu bar. */}
          <Box
            position="fixed"
            inset={0}
            bg="blackAlpha.600"
            zIndex={4000}
            onClick={() => setCompactMenuOpen(false)}
          />
          <Box
            position="fixed"
            top="50%"
            left="50%"
            transform="translate(-50%, -50%)"
            width="min(88vw, 340px)"
            maxH="min(80dvh, 560px)"
            display="flex"
            flexDirection="column"
            overflow="hidden"
            bg="rgba(17, 24, 39, 0.97)"
            border="1px solid rgba(255,255,255,0.16)"
            borderRadius="10px"
            boxShadow="0 24px 60px rgba(0,0,0,0.55)"
            color="white"
            zIndex={4001}
          >
            <HStack justify="space-between" px={4} py={2} bg="rgba(255,255,255,0.08)" flexShrink={0}>
              <Text fontWeight="700" noOfLines={1}>
                {user?.characterName || user?.username || t('menu.menu')}
              </Text>
              <Button
                aria-label={`Close ${t('menu.menu')}`}
                size="sm"
                variant="ghost"
                color="white"
                onClick={() => setCompactMenuOpen(false)}
              >
                X
              </Button>
            </HStack>
            {/* The list scrolls, so every entry stays reachable no matter how
                many the account's permissions add. */}
            <VStack align="stretch" spacing={0} p={2} overflowY="auto" flex="1" minH={0}>
              {menuEntries.map((entry) => {
                const shared = {
                  variant: 'ghost',
                  justifyContent: 'flex-start',
                  fontWeight: '600',
                  color: entry.color ?? 'white',
                  minH: '44px',
                  flexShrink: 0,
                  _hover: { bg: 'whiteAlpha.200' },
                  _active: { bg: 'whiteAlpha.300' }
                } as const;

                return entry.to ? (
                  <Button
                    key={entry.key}
                    as={RouterLink}
                    to={entry.to}
                    {...shared}
                    onClick={() => setCompactMenuOpen(false)}
                  >
                    {entry.label}
                  </Button>
                ) : (
                  <Button
                    key={entry.key}
                    {...shared}
                    onClick={() => {
                      setCompactMenuOpen(false);
                      entry.action?.();
                    }}
                  >
                    {entry.label}
                  </Button>
                );
              })}
            </VStack>
          </Box>
        </>
      ) : null}
      {orderedWindows.map((windowKey) => (
        <DraggableWindow
          key={windowKey}
          id={windowKey}
          title={getWindowTitle(windowKey)}
          dragEnabled={dragEnabled}
          position={positions[windowKey] ?? DEFAULT_POSITIONS[windowKey as WindowKey] ?? POKEMON_STATS_WINDOW_POSITION}
          desktopWidth={getWindowDesktopWidth(windowKey)}
          // Local to the container's stacking context above: this only orders
          // the windows among themselves (click-to-focus raises one) and keeps
          // them over the menu dropdown. Raising the system UX as a whole is
          // done on the container, not here.
          zIndex={3600 + orderedWindows.indexOf(windowKey)}
          onMove={moveWindow}
          onFocus={focusWindow}
          onClose={closeWindow}
        >
          {renderWindow(windowKey)}
        </DraggableWindow>
      ))}
    </Box>
  );
};

export default AccountMenu;
