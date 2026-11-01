import {
  FormEvent,
  KeyboardEvent,
  ReactNode,
  useEffect,
  useMemo,
  useState,
} from "react"

type IconProps = { children: ReactNode; size?: number }
type AdminTab = "members" | "roles" | "bans" | "ownership"
type ConfirmAction = { type: string; user: string } | null

function Icon({ children, size = 20 }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      viewBox="0 0 24 24"
      width={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      {children}
    </svg>
  )
}

const Hash = () => (
  <Icon>
    <path d="M5 9h14M4 15h14M10 3 8 21M16 3l-2 18" />
  </Icon>
)
const Search = () => (
  <Icon>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4-4" />
  </Icon>
)
const Users = () => (
  <Icon>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </Icon>
)
const Bell = () => (
  <Icon>
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
  </Icon>
)
const Plus = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
)
const Smile = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
  </Icon>
)
const Gift = () => (
  <Icon>
    <rect x="3" y="8" width="18" height="4" rx="1" />
    <path d="M12 8v13M5 12v9h14v-9M7.5 8C5 8 5 4 7.5 4 10 4 12 8 12 8s2-4 4.5-4C19 4 19 8 16.5 8" />
  </Icon>
)
const Send = () => (
  <Icon>
    <path d="m22 2-7 20-4-9-9-4ZM22 2 11 13" />
  </Icon>
)
const Chevron = () => (
  <Icon size={16}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
)
const Compass = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="m15 9-2 4-4 2 2-4Z" />
  </Icon>
)
const Volume = () => (
  <Icon>
    <path d="M11 5 6 9H2v6h4l5 4ZM15.5 8.5a5 5 0 0 1 0 7M18 5a9 9 0 0 1 0 14" />
  </Icon>
)
const Mic = () => (
  <Icon>
    <rect x="9" y="2" width="6" height="12" rx="3" />
    <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" />
  </Icon>
)
const Headphones = () => (
  <Icon>
    <path d="M4 14a8 8 0 0 1 16 0M18 19v-5h2a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2ZM6 19v-5H4a2 2 0 0 0-2 2v1a2 2 0 0 0 2 2Z" />
  </Icon>
)
const PhoneOff = () => (
  <Icon>
    <path d="m3 3 18 18M6.6 6.6A15.5 15.5 0 0 0 3 8c0 7 6 13 13 13 .5 0 1-.1 1.5-.2M15 4.2c2.2.7 4.2 2 6 3.8l-4 4-3-2-2 2" />
  </Icon>
)
const X = () => (
  <Icon>
    <path d="m18 6-12 12M6 6l12 12" />
  </Icon>
)
const Calendar = () => (
  <Icon>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M16 3v4M8 3v4M3 10h18" />
  </Icon>
)
const Message = () => (
  <Icon>
    <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z" />
  </Icon>
)
const Phone = () => (
  <Icon>
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 1.9Z" />
  </Icon>
)
const Video = () => (
  <Icon>
    <path d="m16 13 5 3V8l-5 3ZM3 6h13v12H3z" />
  </Icon>
)
const Shield = () => (
  <Icon>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
    <path d="m9 12 2 2 4-4" />
  </Icon>
)
const More = () => (
  <Icon>
    <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
  </Icon>
)
const UserMinus = () => (
  <Icon>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8M16 11h6" />
  </Icon>
)
const Ban = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="m5.6 5.6 12.8 12.8" />
  </Icon>
)
const Crown = () => (
  <Icon>
    <path d="m3 6 4 4 5-7 5 7 4-4-2 13H5Z" />
  </Icon>
)
const Settings = () => (
  <Icon>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" />
  </Icon>
)
const Reply = () => (
  <Icon>
    <path d="m9 17-5-5 5-5M4 12h9a7 7 0 0 1 7 7" />
  </Icon>
)

const servers = [
  { label: "NC", name: "Night Coders", color: "from-violet-500 to-indigo-600" },
  { label: "🎨", name: "Design Club", color: "from-pink-500 to-orange-400" },
  { label: "GG", name: "Game Gang", color: "from-emerald-500 to-cyan-500" },
  { label: "♫", name: "Music Room", color: "from-blue-500 to-violet-500" },
]
const channels = [
  { name: "general" },
  { name: "proyectos", count: 5 },
  { name: "recursos" },
  { name: "off-topic" },
]
const dmPeople = [
  {
    name: "Luna",
    status: "Diseñando",
    avatar: "L",
    color: "from-fuchsia-500 to-violet-600",
    unread: 2,
    online: true,
  },
  {
    name: "Mateo",
    status: "En Focus room",
    avatar: "M",
    color: "from-amber-400 to-orange-600",
    online: true,
  },
  {
    name: "Sofi",
    status: "Hace 8 min",
    avatar: "S",
    color: "from-cyan-400 to-blue-600",
    online: false,
  },
  {
    name: "Ale",
    status: "Escuchando música",
    avatar: "A",
    color: "from-emerald-400 to-teal-600",
    online: true,
  },
]
const memberGroups = [
  {
    role: "ADMIN — 1",
    color: "text-rose-400",
    people: [["L", "Luna", "Diseñando el futuro", "online"]],
  },
  {
    role: "CREADORES — 3",
    color: "text-indigo-400",
    people: [
      ["M", "Mateo", "En Focus room", "online"],
      ["S", "Sofi", "Trabajando", "online"],
      ["A", "Ale", "Escuchando música", "away"],
    ],
  },
  {
    role: "COMUNIDAD — 8",
    color: "text-emerald-400",
    people: [
      ["N", "Nico", "Disponible", "online"],
      ["V", "Vale", "En el móvil", "online"],
      ["J", "Juli", "Ausente", "away"],
    ],
  },
]
const initialMessages = [
  {
    id: 1,
    name: "Luna",
    time: "Hoy, 10:32",
    avatar: "L",
    color: "bg-fuchsia-500",
    text: "¡Buenos días! ¿Vieron el nuevo concepto de la app?",
    reaction: "✨",
    count: 4,
  },
  {
    id: 2,
    name: "Mateo",
    time: "Hoy, 10:34",
    avatar: "M",
    color: "bg-amber-500",
    text: "Sí, se ve increíble. Me encanta cómo quedó la navegación móvil.",
    reaction: "🔥",
    count: 7,
  },
  {
    id: 3,
    name: "Sofi",
    time: "Hoy, 10:36",
    avatar: "S",
    color: "bg-cyan-500",
    text: "Estoy terminando los últimos detalles. En un rato subo el prototipo para que lo prueben.",
  },
]

export default function App() {
  const [activeServer, setActiveServer] = useState(0)
  const [activeChannel, setActiveChannel] = useState("proyectos")
  const [message, setMessage] = useState("")
  const [messages, setMessages] = useState(initialMessages)
  const [showChannels, setShowChannels] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [desktopMembers, setDesktopMembers] = useState(true)
  const [voiceChannel, setVoiceChannel] = useState<string | null>(null)
  const [reactions, setReactions] = useState<Record<number, number>>({
    1: 4,
    2: 7,
  })
  const [showProfile, setShowProfile] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [dmMode, setDmMode] = useState(false)
  const [activeDM, setActiveDM] = useState<string | null>("Luna")
  const [dmMessage, setDmMessage] = useState("")
  const [dmMessages, setDmMessages] = useState([
    {
      mine: false,
      text: "¡Hey! ¿Tenés un minuto para revisar el prototipo?",
      time: "11:42",
    },
    { mine: true, text: "Sí, claro. Mandámelo y lo veo ahora.", time: "11:44" },
    {
      mine: false,
      text: "Genial, te dejé acceso al archivo. La navegación ya está lista.",
      time: "11:45",
    },
  ])
  const [showAdmin, setShowAdmin] = useState(false)
  const [adminTab, setAdminTab] = useState<AdminTab>("members")
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null)
  const [notice, setNotice] = useState("")
  const [bannedUsers, setBannedUsers] = useState(["pixel_404", "ghost_user"])
  const [selectedMember, setSelectedMember] = useState<string | null>(null)

  const searchResults = useMemo(
    () =>
      messages.filter(
        (item) =>
          !searchQuery ||
          `${item.name} ${item.text}`
            .toLowerCase()
            .includes(searchQuery.toLowerCase()),
      ),
    [messages, searchQuery],
  )

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(""), 3000)
    return () => window.clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    function closeTopLayer(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return
      if (confirmAction) setConfirmAction(null)
      else if (showProfile) setShowProfile(false)
      else if (showAdmin) setShowAdmin(false)
      else if (showSearch) {
        setShowSearch(false)
        setSearchQuery("")
      } else if (selectedMember) setSelectedMember(null)
      else {
        setShowChannels(false)
        setMembersOpen(false)
      }
    }
    window.addEventListener("keydown", closeTopLayer)
    return () => window.removeEventListener("keydown", closeTopLayer)
  }, [confirmAction, selectedMember, showAdmin, showProfile, showSearch])

  function sendMessage(event: FormEvent) {
    event.preventDefault()
    if (!message.trim()) return
    setMessages((items) => [
      ...items,
      {
        id: Date.now(),
        name: "Tú",
        time: "Ahora",
        avatar: "T",
        color: "bg-indigo-500",
        text: message.trim(),
      },
    ])
    setMessage("")
  }

  function sendDM(event: FormEvent) {
    event.preventDefault()
    if (!dmMessage.trim()) return
    setDmMessages((items) => [
      ...items,
      { mine: true, text: dmMessage.trim(), time: "Ahora" },
    ])
    setDmMessage("")
  }

  function submitOnEnter(
    event: KeyboardEvent<HTMLTextAreaElement>,
    form: "channel" | "dm",
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  function ServerRail() {
    return (
      <aside className="z-40 flex h-full w-[72px] shrink-0 flex-col items-center gap-3 border-r border-white/5 bg-[#111219] py-4">
        <button
          onClick={() => {
            setDmMode(true)
            setShowChannels(window.innerWidth < 768)
          }}
          className={`grid h-12 w-12 place-items-center text-lg font-black shadow-lg transition hover:rounded-xl focus-visible:outline-2 focus-visible:outline-indigo-300 ${
            dmMode
              ? "rounded-[16px] bg-indigo-500 shadow-indigo-500/20"
              : "rounded-[24px] bg-indigo-500/80"
          }`}
          aria-label="Mensajes directos"
        >
          N
        </button>
        <div className="h-px w-8 bg-white/10" />
        {servers.map((server, index) => (
          <div className="group relative" key={server.name}>
            <button
              aria-label={server.name}
              onClick={() => {
                setActiveServer(index)
                setDmMode(false)
                setShowChannels(false)
              }}
              className={`relative grid h-12 w-12 place-items-center bg-gradient-to-br text-sm font-bold transition-all focus-visible:outline-2 focus-visible:outline-indigo-300 ${server.color} ${
                !dmMode && activeServer === index
                  ? "rounded-[16px]"
                  : "rounded-[24px] opacity-70 hover:rounded-[16px] hover:opacity-100"
              }`}
            >
              {!dmMode && activeServer === index && (
                <span className="absolute -left-[14px] h-8 w-1 rounded-r-full bg-white" />
              )}
              {server.label}
            </button>
            <span className="pointer-events-none absolute left-[58px] top-1/2 z-50 hidden -translate-y-1/2 whitespace-nowrap rounded-lg bg-zinc-950 px-3 py-2 text-xs font-semibold shadow-xl group-hover:block">
              {server.name}
            </span>
          </div>
        ))}
        <button
          onClick={() => setNotice("Crear un nuevo servidor")}
          className="grid h-12 w-12 place-items-center rounded-[24px] bg-[#22242d] text-emerald-400 transition hover:rounded-[16px] hover:bg-emerald-500 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-300"
          aria-label="Agregar servidor"
        >
          <Plus />
        </button>
        <button
          onClick={() => setNotice("Explorando comunidades")}
          className="grid h-12 w-12 place-items-center rounded-[24px] bg-[#22242d] text-emerald-400 transition hover:rounded-[16px] hover:bg-emerald-500 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-300"
          aria-label="Explorar"
        >
          <Compass />
        </button>
        <button
          onClick={() => setShowProfile(true)}
          className="mt-auto h-10 w-10 rounded-[14px] bg-gradient-to-br from-indigo-400 to-violet-700 p-[2px] focus-visible:outline-2 focus-visible:outline-indigo-300"
          aria-label="Ver perfil"
        >
          <span className="grid h-full w-full place-items-center rounded-[12px] bg-[#292b35] text-xs font-bold">
            TU
          </span>
        </button>
      </aside>
    )
  }

  function UserPanel() {
    return (
      <div className="flex h-[58px] shrink-0 items-center gap-2 border-t border-white/5 bg-[#111219] px-2">
        <button
          onClick={() => setShowProfile(true)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-xl p-1 text-left hover:bg-white/5"
        >
          <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-[13px] bg-gradient-to-br from-indigo-400 to-violet-700 text-xs font-bold">
            TU
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#111219] bg-emerald-400" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-bold">Tu nombre</span>
            <span className="block text-[10px] text-zinc-500">En línea</span>
          </span>
        </button>
        <button
          className="text-zinc-500 hover:text-white"
          aria-label="Micrófono"
        >
          <Mic />
        </button>
        <button
          className="text-zinc-500 hover:text-white"
          aria-label="Auriculares"
        >
          <Headphones />
        </button>
        <button className="text-zinc-500 hover:text-white" aria-label="Ajustes">
          <Settings />
        </button>
      </div>
    )
  }

  function ChannelSidebar({ overlay = false }: { overlay?: boolean }) {
    return (
      <aside
        className={`${
          overlay
            ? "absolute inset-y-0 left-[72px] z-30 flex w-[260px] shadow-2xl"
            : "hidden w-[260px] shrink-0 lg:flex"
        } flex-col border-r border-white/5 bg-[#17181f]`}
      >
        <div className="flex h-[68px] shrink-0 items-center justify-between border-b border-white/5 px-4">
          <div>
            <p className="font-bold">Night Coders</p>
            <p className="text-xs text-zinc-500">12 miembros conectados</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setShowChannels(false)
                setShowAdmin(true)
              }}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white"
              aria-label="Administrar servidor"
            >
              <Shield />
            </button>
            {overlay && (
              <button
                onClick={() => setShowChannels(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/5"
                aria-label="Cerrar canales"
              >
                <X />
              </button>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <button
            onClick={() => {
              setShowSearch(true)
              setShowChannels(false)
            }}
            className="mb-5 flex w-full items-center gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-sm text-zinc-500 hover:bg-white/10"
          >
            <Search /> Buscar
          </button>
          <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            <span>Canales de texto</span>
            <button
              onClick={() => setNotice("Nuevo canal de texto")}
              aria-label="Agregar canal"
            >
              <Plus />
            </button>
          </div>
          {channels.map((channel) => (
            <button
              key={channel.name}
              onClick={() => {
                setActiveChannel(channel.name)
                setShowChannels(false)
              }}
              className={`mb-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                activeChannel === channel.name
                  ? "bg-indigo-500/15 text-indigo-200"
                  : "text-zinc-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Hash />
              <span>{channel.name}</span>
              {channel.count && (
                <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">
                  {channel.count}
                </span>
              )}
            </button>
          ))}
          <div className="mb-2 mt-6 flex items-center justify-between px-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            <span>Canales de voz</span>
            <button
              onClick={() => setNotice("Nuevo canal de voz")}
              aria-label="Agregar canal de voz"
            >
              <Plus />
            </button>
          </div>
          {["Sala creativa", "Focus room", "Café"].map((channel, index) => (
            <button
              key={channel}
              onClick={() => {
                setVoiceChannel(channel)
                setShowChannels(false)
              }}
              className={`mb-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                voiceChannel === channel
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "text-zinc-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Volume />
              <span>{channel}</span>
              {index === 0 && (
                <span className="ml-auto text-[10px] text-zinc-600">3</span>
              )}
            </button>
          ))}
        </div>
        {voiceChannel && (
          <div className="border-t border-white/5 bg-[#111219] p-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="relative text-emerald-400">
                <Volume />
                <span className="absolute -right-1 -top-1 h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-emerald-300">
                  Voz conectada
                </span>
                <span className="block truncate text-[10px] text-zinc-500">
                  {voiceChannel} / Night Coders
                </span>
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                className="grid h-8 place-items-center rounded-lg bg-white/5 text-zinc-400 hover:text-white"
                aria-label="Silenciar"
              >
                <Mic />
              </button>
              <button
                className="grid h-8 place-items-center rounded-lg bg-white/5 text-zinc-400 hover:text-white"
                aria-label="Ensordecer"
              >
                <Headphones />
              </button>
              <button
                onClick={() => setVoiceChannel(null)}
                className="grid h-8 place-items-center rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white"
                aria-label="Desconectar"
              >
                <PhoneOff />
              </button>
            </div>
          </div>
        )}
        <UserPanel />
      </aside>
    )
  }

  function DMList({ overlay = false }: { overlay?: boolean }) {
    return (
      <aside
        className={`${
          overlay
            ? "absolute inset-y-0 left-[72px] z-30 flex w-[calc(100%-72px)] max-w-[340px] shadow-2xl"
            : "hidden w-[260px] shrink-0 md:flex"
        } flex-col border-r border-white/5 bg-[#17181f]`}
      >
        <div className="flex h-[68px] shrink-0 items-center gap-3 border-b border-white/5 px-4">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300">
            <Message />
          </span>
          <span className="flex-1">
            <span className="block font-bold">Mensajes</span>
            <span className="block text-[11px] text-zinc-500">
              Conversaciones privadas
            </span>
          </span>
          {overlay && (
            <button
              onClick={() => setShowChannels(false)}
              className="text-zinc-400"
              aria-label="Cerrar"
            >
              <X />
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <button className="mb-4 flex w-full items-center gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-zinc-500 hover:bg-white/10">
            <Search />
            <span className="text-sm">Buscar conversación</span>
          </button>
          <button className="mb-4 flex w-full items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-3 text-left text-sm font-semibold text-zinc-300 hover:bg-white/5">
            <span className="text-zinc-500">
              <Users />
            </span>
            Amigos
            <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-[10px]">
              3
            </span>
          </button>
          <div className="mb-2 flex items-center justify-between px-2 text-[10px] font-bold uppercase tracking-wider text-zinc-600">
            <span>Mensajes directos — 4</span>
            <button
              onClick={() => setNotice("Nuevo mensaje")}
              aria-label="Nuevo mensaje"
            >
              <Plus />
            </button>
          </div>
          {dmPeople.map((person) => (
            <button
              key={person.name}
              onClick={() => {
                setActiveDM(person.name)
                setShowChannels(false)
              }}
              className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                activeDM === person.name
                  ? "bg-white/[0.07]"
                  : "hover:bg-white/5"
              }`}
            >
              <span
                className={`relative grid h-10 w-10 place-items-center rounded-[14px] bg-gradient-to-br ${person.color} text-sm font-bold`}
              >
                {person.avatar}
                <span
                  className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-[3px] border-[#17181f] ${
                    person.online ? "bg-emerald-400" : "bg-zinc-600"
                  }`}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {person.name}
                </span>
                <span className="block truncate text-[11px] text-zinc-500">
                  {person.status}
                </span>
              </span>
              {person.unread && (
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold">
                  {person.unread}
                </span>
              )}
            </button>
          ))}
        </div>
        <UserPanel />
      </aside>
    )
  }

  function MemberList({ drawer = false }: { drawer?: boolean }) {
    return (
      <aside
        className={`${
          drawer
            ? "absolute inset-y-0 right-0 z-30 flex w-[280px] shadow-2xl"
            : "hidden w-[240px] shrink-0 xl:flex"
        } flex-col border-l border-white/5 bg-[#17181f] p-4`}
      >
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="font-bold">Miembros · 12</p>
            <p className="text-xs text-zinc-500">conectados</p>
          </div>
          {drawer && (
            <button
              onClick={() => setMembersOpen(false)}
              className="text-zinc-400"
              aria-label="Cerrar miembros"
            >
              <X />
            </button>
          )}
        </div>
        <div className="overflow-y-auto">
          {memberGroups.map((group) => (
            <div className="mb-6" key={group.role}>
              <p
                className={`mb-2 text-[10px] font-bold tracking-wider ${group.color}`}
              >
                {group.role}
              </p>
              <div className="space-y-1">
                {group.people.map(([avatar, name, status, presence]) => (
                  <button
                    key={name}
                    onClick={() => setSelectedMember(name)}
                    className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-white/5"
                  >
                    <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-700 text-xs font-bold">
                      {avatar}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#17181f] ${
                          presence === "away"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                        }`}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">
                        {name}
                      </span>
                      <span className="block truncate text-[11px] text-zinc-500">
                        {status}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </aside>
    )
  }

  function SearchPanel() {
    return (
      <aside className="absolute inset-y-0 right-0 z-30 flex w-full max-w-[360px] flex-col border-l border-white/10 bg-[#14151c] shadow-2xl xl:relative xl:w-[360px] xl:shrink-0">
        <div className="flex h-[68px] shrink-0 items-center justify-between border-b border-white/5 px-4">
          <div>
            <p className="font-bold">Resultados</p>
            <p className="text-xs text-zinc-500">
              {searchResults.length} mensajes
            </p>
          </div>
          <button
            onClick={() => {
              setShowSearch(false)
              setSearchQuery("")
            }}
            className="text-zinc-400 hover:text-white"
            aria-label="Cerrar búsqueda"
          >
            <X />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="mb-4 flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-zinc-400">
            <Search />
            <input
              autoFocus
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-600"
              placeholder={`Buscar en #${activeChannel}`}
            />
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            <button
              onClick={() => setSearchQuery("Luna")}
              className="rounded-lg bg-indigo-500/10 px-2.5 py-1.5 text-xs text-indigo-300"
            >
              de: Luna
            </button>
            <button
              onClick={() => setSearchQuery("app")}
              className="rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-zinc-400"
            >
              app
            </button>
          </div>
          <div className="space-y-3">
            {searchResults.map((item) => (
              <button
                key={item.id}
                onClick={() => setShowSearch(false)}
                className="flex w-full items-start gap-3 rounded-2xl border border-white/5 bg-[#1c1d25] p-3 text-left transition hover:border-indigo-400/30"
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${item.color} text-xs font-bold`}
                >
                  {item.avatar}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-bold">{item.name}</span>
                    <span className="text-[10px] text-zinc-600">
                      en #{activeChannel}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm leading-5 text-zinc-400">
                    {item.text}
                  </span>
                  <span className="mt-2 block text-[10px] text-zinc-600">
                    {item.time}
                  </span>
                </span>
              </button>
            ))}
            {!searchResults.length && (
              <div className="py-16 text-center">
                <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-white/5 text-zinc-600">
                  <Search />
                </span>
                <p className="text-sm font-semibold">Sin resultados</p>
                <p className="mt-1 text-xs text-zinc-600">
                  Probá con otros términos.
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>
    )
  }

  function ChatArea() {
    return (
      <section className="flex min-w-0 flex-1 flex-col bg-[#17181f]">
        <header className="z-10 flex h-[68px] shrink-0 items-center gap-3 border-b border-white/5 bg-[#1c1d25]/95 px-4 backdrop-blur-xl">
          <button
            className="flex min-w-0 items-center gap-2 text-left lg:pointer-events-none"
            onClick={() => setShowChannels(true)}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300">
              <Hash />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-bold">
                {activeChannel}
              </span>
              <span className="block truncate text-[11px] text-zinc-500 lg:hidden">
                Night Coders
              </span>
            </span>
            <span className="text-zinc-500 lg:hidden">
              <Chevron />
            </span>
          </button>
          <div className="ml-auto hidden w-full max-w-[420px] items-center gap-2 rounded-xl bg-[#292b35] px-3 py-2 text-zinc-500 md:flex">
            <Search />
            <input
              value={searchQuery}
              onFocus={() => setShowSearch(true)}
              onChange={(event) => {
                setSearchQuery(event.target.value)
                setShowSearch(true)
              }}
              className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-600"
              placeholder={`Buscar en #${activeChannel}`}
            />
          </div>
          <button
            onClick={() => setShowSearch(true)}
            className="text-zinc-400 transition hover:text-white md:hidden"
            aria-label="Buscar mensajes"
          >
            <Search />
          </button>
          <button
            onClick={() => setNotice("No tenés notificaciones nuevas")}
            className="text-zinc-400 transition hover:text-white"
            aria-label="Notificaciones"
          >
            <Bell />
          </button>
          <button
            onClick={() => {
              if (window.innerWidth >= 1280)
                setDesktopMembers((value) => !value)
              else setMembersOpen((value) => !value)
            }}
            className="text-zinc-400 transition hover:text-white"
            aria-label="Miembros"
          >
            <Users />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8">
          <div className="mx-auto max-w-[880px]">
            <div className="mb-9">
              <div className="mb-4 grid h-16 w-16 place-items-center rounded-[20px] bg-indigo-500 text-3xl font-bold shadow-lg shadow-indigo-500/20">
                #
              </div>
              <p className="text-2xl font-extrabold">
                Bienvenido a #{activeChannel}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-500">
                Este es el comienzo del canal. Compartí ideas, avances y todo lo
                que estás creando.
              </p>
            </div>
            <div className="mb-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
              <span className="h-px flex-1 bg-white/5" /> Hoy{" "}
              <span className="h-px flex-1 bg-white/5" />
            </div>
            <div className="space-y-2">
              {messages.map((item) => (
                <article
                  key={item.id}
                  className="group relative -mx-3 flex items-start gap-3 rounded-xl px-3 py-3 hover:bg-white/[0.02]"
                >
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-[15px] ${item.color} font-bold shadow-lg`}
                  >
                    {item.avatar}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-bold">{item.name}</span>
                      <span className="text-[10px] text-zinc-600">
                        {item.time}
                      </span>
                    </div>
                    <p className="mt-1 text-[14px] leading-5 text-zinc-300">
                      {item.text}
                    </p>
                    {item.reaction && (
                      <button
                        onClick={() =>
                          setReactions((current) => ({
                            ...current,
                            [item.id]: (current[item.id] ?? 0) + 1,
                          }))
                        }
                        className="mt-2 flex items-center gap-1.5 rounded-lg border border-indigo-400/30 bg-indigo-500/10 px-2 py-1 text-xs text-indigo-200 transition hover:bg-indigo-500/20 active:scale-95"
                      >
                        {item.reaction}{" "}
                        <span>{reactions[item.id] ?? item.count}</span>
                      </button>
                    )}
                  </div>
                  <div className="absolute -top-3 right-3 hidden overflow-hidden rounded-lg border border-white/10 bg-[#22242d] shadow-xl group-hover:flex">
                    <button
                      onClick={() =>
                        setReactions((current) => ({
                          ...current,
                          [item.id]: (current[item.id] ?? 0) + 1,
                        }))
                      }
                      className="p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
                      aria-label="Reaccionar"
                    >
                      <Smile />
                    </button>
                    <button
                      onClick={() => setMessage(`@${item.name} `)}
                      className="p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
                      aria-label="Responder"
                    >
                      <Reply />
                    </button>
                    <button
                      onClick={() => setNotice("Más opciones de mensaje")}
                      className="p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
                      aria-label="Más opciones"
                    >
                      <More />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
        {voiceChannel && (
          <div className="mx-3 mb-2 flex items-center gap-3 rounded-[18px] border border-emerald-400/20 bg-[#24262f] p-3 shadow-2xl lg:hidden">
            <span className="relative grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Volume />
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-emerald-300">
                Voz conectada
              </span>
              <span className="block truncate text-[11px] text-zinc-500">
                {voiceChannel} / Night Coders
              </span>
            </span>
            <button
              onClick={() => setVoiceChannel(null)}
              className="grid h-9 w-9 place-items-center rounded-xl bg-rose-500/15 text-rose-400"
              aria-label="Desconectar"
            >
              <PhoneOff />
            </button>
          </div>
        )}
        <form
          onSubmit={sendMessage}
          className="shrink-0 bg-[#1c1d25] px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 md:px-6"
        >
          <div className="mx-auto flex max-w-[920px] items-end gap-2 rounded-[18px] border border-white/5 bg-[#262832] p-2 shadow-inner focus-within:border-indigo-400/30">
            <button
              type="button"
              onClick={() => setNotice("Adjuntar archivo")}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/5 text-zinc-400 hover:text-white"
              aria-label="Agregar"
            >
              <Plus />
            </button>
            <textarea
              rows={1}
              value={message}
              onKeyDown={(event) => submitOnEnter(event, "channel")}
              onChange={(event) => setMessage(event.target.value)}
              className="max-h-28 min-h-9 min-w-0 flex-1 resize-none bg-transparent py-2 text-sm text-white outline-none placeholder:text-zinc-600"
              placeholder={`Mensaje #${activeChannel}`}
            />
            {!message && (
              <>
                <button
                  type="button"
                  className="p-2 text-zinc-500 hover:text-white"
                  aria-label="Regalo"
                >
                  <Gift />
                </button>
                <button
                  type="button"
                  className="p-2 text-zinc-500 hover:text-white"
                  aria-label="Emoji"
                >
                  <Smile />
                </button>
              </>
            )}
            {message && (
              <button
                type="submit"
                className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 hover:bg-indigo-400"
                aria-label="Enviar"
              >
                <Send />
              </button>
            )}
          </div>
        </form>
      </section>
    )
  }

  function DMArea() {
    const person =
      dmPeople.find((item) => item.name === activeDM) ??
      {
        name: activeDM ?? "Luna",
        avatar: activeDM?.[0] ?? "L",
        color: "from-indigo-500 to-violet-700",
        online: true,
        status: "En línea",
      } as typeof dmPeople[number]
    return (
      <section className="flex min-w-0 flex-1 flex-col bg-[#17181f]">
        <header className="flex h-[68px] shrink-0 items-center gap-3 border-b border-white/5 bg-[#1c1d25]/95 px-4 backdrop-blur-xl">
          <button
            onClick={() => setShowChannels(true)}
            className="rotate-90 text-zinc-400 md:hidden"
            aria-label="Conversaciones"
          >
            <Chevron />
          </button>
          <span
            className={`relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br ${person.color} text-xs font-bold`}
          >
            {person.avatar}
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#17181f] bg-emerald-400" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">
              {person.name}
            </span>
            <span className="block text-[10px] text-emerald-400">En línea</span>
          </span>
          <button
            onClick={() => setNotice(`Llamando a ${person.name}`)}
            className="rounded-xl p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
            aria-label="Llamar"
          >
            <Phone />
          </button>
          <button
            onClick={() => setNotice(`Iniciando video con ${person.name}`)}
            className="rounded-xl p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
            aria-label="Videollamada"
          >
            <Video />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 md:px-8">
          <div className="mx-auto max-w-[760px]">
            <div className="mb-10">
              <div
                className={`grid h-24 w-24 place-items-center rounded-[28px] bg-gradient-to-br ${person.color} text-3xl font-bold`}
              >
                {person.avatar}
              </div>
              <p className="mt-4 text-2xl font-extrabold">{person.name}</p>
              <p className="mt-1 text-sm text-zinc-500">
                Este es el comienzo de tu conversación con {person.name}.
              </p>
            </div>
            <div className="space-y-3">
              {dmMessages.map((item, index) => (
                <div
                  key={index}
                  className={`flex ${
                    item.mine ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[78%] rounded-2xl px-4 py-3 ${
                      item.mine
                        ? "rounded-br-md bg-indigo-500 text-white"
                        : "rounded-bl-md bg-[#272933] text-zinc-200"
                    }`}
                  >
                    <p className="text-sm leading-5">{item.text}</p>
                    <p
                      className={`mt-1 text-right text-[9px] ${
                        item.mine ? "text-indigo-200" : "text-zinc-600"
                      }`}
                    >
                      {item.time}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <form onSubmit={sendDM} className="shrink-0 bg-[#1c1d25] p-3 md:px-6">
          <div className="mx-auto flex max-w-[800px] items-end gap-2 rounded-[18px] bg-[#292b35] p-2 focus-within:ring-1 focus-within:ring-indigo-400/30">
            <button
              type="button"
              className="grid h-9 w-9 place-items-center rounded-xl bg-white/5 text-zinc-400"
            >
              <Plus />
            </button>
            <textarea
              rows={1}
              value={dmMessage}
              onKeyDown={(event) => submitOnEnter(event, "dm")}
              onChange={(event) => setDmMessage(event.target.value)}
              className="min-h-9 min-w-0 flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-zinc-600"
              placeholder={`Mensaje a ${person.name}`}
            />
            {dmMessage ? (
              <button className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500">
                <Send />
              </button>
            ) : (
              <button type="button" className="p-2 text-zinc-500">
                <Smile />
              </button>
            )}
          </div>
        </form>
      </section>
    )
  }

  const adminMembers = [
    ["Luna", "@luna", "Admin", "L"],
    ["Mateo", "@mateo.dev", "Creador", "M"],
    ["Sofi", "@sofi", "Creador", "S"],
    ["Ale", "@alejandro", "Comunidad", "A"],
    ["Nico", "@nico", "Comunidad", "N"],
  ]

  return (
    <main className="h-dvh overflow-hidden bg-[#090a10] text-white">
      <section className="relative flex h-full w-full overflow-hidden bg-[#17181f]">
        <ServerRail />
        {dmMode ? <DMList /> : <ChannelSidebar />}
        {dmMode ? <DMArea /> : <ChatArea />}
        {!dmMode && showSearch && <SearchPanel />}
        {!dmMode && !showSearch && desktopMembers && <MemberList />}

        {showChannels && (
          <div
            className="absolute inset-0 z-20 bg-black/50 backdrop-blur-[2px] lg:hidden"
            onClick={() => setShowChannels(false)}
          />
        )}
        {showChannels &&
          (dmMode ? <DMList overlay /> : <ChannelSidebar overlay />)}
        {membersOpen && (
          <>
            <div
              className="absolute inset-0 z-20 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setMembersOpen(false)}
            />
            <MemberList drawer />
          </>
        )}

        {selectedMember && (
          <div className="absolute right-4 top-24 z-40 w-[300px] rounded-2xl border border-white/10 bg-[#22242d] p-4 shadow-2xl">
            <button
              onClick={() => setSelectedMember(null)}
              className="absolute right-3 top-3 text-zinc-500 hover:text-white"
              aria-label="Cerrar perfil de miembro"
            >
              <X />
            </button>
            <div className="grid h-16 w-16 place-items-center rounded-[20px] bg-gradient-to-br from-indigo-500 to-violet-700 text-xl font-bold">
              {selectedMember[0]}
            </div>
            <p className="mt-3 text-lg font-extrabold">{selectedMember}</p>
            <p className="text-xs text-zinc-500">
              @{selectedMember.toLowerCase()}
            </p>
            <div className="mt-4 rounded-xl bg-white/[0.03] p-3">
              <p className="text-[10px] font-bold uppercase text-zinc-600">
                Acerca de mí
              </p>
              <p className="mt-2 text-sm text-zinc-300">
                Creando cosas increíbles con la comunidad de Night Coders.
              </p>
            </div>
            <button
              onClick={() => {
                setDmMode(true)
                setActiveDM(selectedMember)
                setSelectedMember(null)
              }}
              className="mt-3 w-full rounded-xl bg-indigo-500 py-2.5 text-sm font-bold hover:bg-indigo-400"
            >
              Enviar mensaje
            </button>
          </div>
        )}

        {showProfile && (
          <div
            className="absolute inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-md"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setShowProfile(false)
            }}
          >
            <div className="w-full max-w-[600px] overflow-hidden rounded-[28px] border border-white/10 bg-[#111219] shadow-2xl">
              <div className="relative h-40 bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600">
                <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_20%_30%,white_0,transparent_25%),radial-gradient(circle_at_80%_60%,white_0,transparent_20%)]" />
                <button
                  onClick={() => setShowProfile(false)}
                  className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-xl bg-black/25 backdrop-blur hover:bg-black/40"
                  aria-label="Cerrar perfil"
                >
                  <X />
                </button>
              </div>
              <div className="relative px-6 pb-7">
                <div className="-mt-12 flex items-end justify-between">
                  <div className="relative grid h-24 w-24 place-items-center rounded-[28px] border-[6px] border-[#111219] bg-gradient-to-br from-indigo-400 to-violet-700 text-2xl font-extrabold">
                    TU
                    <span className="absolute bottom-1 right-1 h-5 w-5 rounded-full border-4 border-[#111219] bg-emerald-400" />
                  </div>
                  <button
                    onClick={() => setNotice("Editor de perfil abierto")}
                    className="mb-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-bold shadow-lg shadow-indigo-500/20 hover:bg-indigo-400"
                  >
                    Editar perfil
                  </button>
                </div>
                <div className="mt-4">
                  <p className="text-2xl font-extrabold">Tu nombre</p>
                  <p className="text-sm text-zinc-500">@tunombre</p>
                </div>
                <p className="mt-4 text-sm leading-6 text-zinc-300">
                  Diseñando experiencias digitales y construyendo productos con
                  buena gente. Siempre aprendiendo algo nuevo.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <span className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300">
                    Admin
                  </span>
                  <span className="rounded-lg bg-indigo-500/10 px-2.5 py-1.5 text-xs font-semibold text-indigo-300">
                    Creador
                  </span>
                  <span className="rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300">
                    Early member
                  </span>
                </div>
                <div className="mt-6 grid grid-cols-3 gap-2">
                  {[
                    ["24", "Amigos"],
                    ["8", "Servidores"],
                    ["1.2k", "Mensajes"],
                  ].map(([value, label]) => (
                    <div
                      key={label}
                      className="rounded-2xl border border-white/5 bg-white/[0.03] p-3 text-center"
                    >
                      <p className="font-extrabold">{value}</p>
                      <p className="mt-0.5 text-[10px] text-zinc-600">
                        {label}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-6 rounded-2xl border border-white/5 bg-[#1c1d25] p-4">
                  <p className="mb-3 text-xs font-bold uppercase tracking-wider text-zinc-500">
                    Acerca de mí
                  </p>
                  <div className="flex items-center gap-3 text-sm text-zinc-300">
                    <span className="text-indigo-400">
                      <Calendar />
                    </span>
                    <span>Miembro desde marzo de 2024</span>
                  </div>
                  <div className="mt-4 border-t border-white/5 pt-4">
                    <p className="text-xs text-zinc-500">Conexiones</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span className="rounded-lg bg-white/5 px-2.5 py-1.5 text-xs">
                        Figma
                      </span>
                      <span className="rounded-lg bg-white/5 px-2.5 py-1.5 text-xs">
                        GitHub
                      </span>
                      <span className="rounded-lg bg-white/5 px-2.5 py-1.5 text-xs">
                        Spotify
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {showAdmin && (
          <div className="absolute inset-0 z-[60] flex bg-[#111219]">
            <aside className="hidden w-[260px] shrink-0 border-r border-white/5 p-6 md:block">
              <div className="mb-8 flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-500/10 text-rose-400">
                  <Shield />
                </span>
                <div>
                  <p className="font-bold">Night Coders</p>
                  <p className="text-xs text-zinc-500">Administrar servidor</p>
                </div>
              </div>
              <nav className="space-y-1">
                {([
                  ["members", "Miembros"],
                  ["roles", "Roles"],
                  ["bans", "Baneados"],
                  ["ownership", "Ownership"],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setAdminTab(key)}
                    className={`w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${
                      adminTab === key
                        ? "bg-indigo-500 text-white"
                        : "text-zinc-500 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </nav>
            </aside>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex h-[68px] shrink-0 items-center gap-3 border-b border-white/5 px-4 md:px-8">
                <div className="flex gap-1 overflow-x-auto md:hidden">
                  {([
                    ["members", "Miembros"],
                    ["roles", "Roles"],
                    ["bans", "Baneados"],
                    ["ownership", "Ownership"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setAdminTab(key)}
                      className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold ${
                        adminTab === key ? "bg-indigo-500" : "text-zinc-500"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="hidden flex-1 text-lg font-bold md:block">
                  Administrar servidor
                </p>
                <button
                  onClick={() => setShowAdmin(false)}
                  className="ml-auto grid h-10 w-10 place-items-center rounded-full border border-white/10 text-zinc-400 hover:bg-white/5 hover:text-white"
                  aria-label="Cerrar administración"
                >
                  <X />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-8">
                <div className="mx-auto max-w-[900px]">
                  {adminTab === "members" && (
                    <>
                      <div className="mb-6">
                        <p className="text-2xl font-extrabold">Miembros</p>
                        <p className="mt-1 text-sm text-zinc-500">
                          Gestioná quién forma parte de Night Coders.
                        </p>
                      </div>
                      <div className="mb-5 flex max-w-md items-center gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-zinc-500">
                        <Search />
                        <input
                          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                          placeholder="Buscar miembros"
                        />
                      </div>
                      <p className="mb-3 text-xs font-bold text-zinc-500">
                        12 MIEMBROS
                      </p>
                      <div className="overflow-hidden rounded-2xl border border-white/5">
                        <div className="hidden grid-cols-[1fr_160px_120px] bg-white/[0.025] px-4 py-3 text-[10px] font-bold uppercase text-zinc-600 md:grid">
                          <span>Usuario</span>
                          <span>Rol</span>
                          <span className="text-right">Acciones</span>
                        </div>
                        {adminMembers.map(([name, handle, role, avatar]) => (
                          <div
                            key={name}
                            className="grid grid-cols-[1fr_auto] items-center gap-3 border-t border-white/5 p-3 first:border-t-0 md:grid-cols-[1fr_160px_120px] md:px-4"
                          >
                            <span className="flex min-w-0 items-center gap-3">
                              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-700 text-sm font-bold">
                                {avatar}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-sm font-semibold">
                                  {name}
                                </span>
                                <span className="block text-[11px] text-zinc-600">
                                  {handle}
                                </span>
                              </span>
                            </span>
                            <span className="hidden text-sm text-zinc-400 md:block">
                              {role}
                            </span>
                            <span className="flex justify-end gap-3">
                              <button
                                onClick={() =>
                                  setConfirmAction({
                                    type: "Expulsar",
                                    user: name,
                                  })
                                }
                                className="text-zinc-500 hover:text-amber-400"
                                aria-label={`Expulsar a ${name}`}
                              >
                                <UserMinus />
                              </button>
                              <button
                                onClick={() =>
                                  setConfirmAction({
                                    type: "Banear",
                                    user: name,
                                  })
                                }
                                className="text-zinc-500 hover:text-rose-400"
                                aria-label={`Banear a ${name}`}
                              >
                                <Ban />
                              </button>
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  {adminTab === "roles" && (
                    <>
                      <div className="mb-6 flex items-center justify-between">
                        <div>
                          <p className="text-2xl font-extrabold">
                            Roles del servidor
                          </p>
                          <p className="mt-1 text-sm text-zinc-500">
                            Controlá permisos y acceso.
                          </p>
                        </div>
                        <button
                          onClick={() => setNotice("Nuevo rol creado")}
                          className="flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-bold hover:bg-indigo-400"
                        >
                          <Plus />
                          <span className="hidden sm:inline">Crear rol</span>
                        </button>
                      </div>
                      {[
                        {
                          name: "Admin",
                          count: 1,
                          color: "bg-rose-400",
                          perms: "Todos los permisos",
                        },
                        {
                          name: "Moderador",
                          count: 2,
                          color: "bg-amber-400",
                          perms: "Gestionar mensajes y miembros",
                        },
                        {
                          name: "Creador",
                          count: 3,
                          color: "bg-indigo-400",
                          perms: "Crear eventos y contenido",
                        },
                        {
                          name: "Comunidad",
                          count: 8,
                          color: "bg-emerald-400",
                          perms: "Permisos básicos",
                        },
                      ].map((role) => (
                        <button
                          key={role.name}
                          onClick={() => setNotice(`Editando rol ${role.name}`)}
                          className="mb-2 flex w-full items-center gap-3 rounded-2xl border border-white/5 bg-white/[0.025] p-4 text-left hover:border-white/10"
                        >
                          <span
                            className={`h-3 w-3 rounded-full ${role.color}`}
                          />
                          <span className="flex-1">
                            <span className="block text-sm font-bold">
                              {role.name}
                            </span>
                            <span className="block text-[11px] text-zinc-600">
                              {role.perms}
                            </span>
                          </span>
                          <span className="text-xs text-zinc-500">
                            {role.count}
                          </span>
                          <More />
                        </button>
                      ))}
                      <div className="mt-4 rounded-2xl border border-indigo-400/15 bg-indigo-500/5 p-4 text-xs leading-5 text-zinc-400">
                        Los roles superiores pueden gestionar los roles que se
                        encuentren debajo de ellos.
                      </div>
                    </>
                  )}
                  {adminTab === "bans" && (
                    <>
                      <div className="mb-6">
                        <p className="text-2xl font-extrabold">
                          Usuarios baneados
                        </p>
                        <p className="mt-1 text-sm text-zinc-500">
                          {bannedUsers.length} usuarios no pueden volver a
                          unirse.
                        </p>
                      </div>
                      {bannedUsers.map((user, index) => (
                        <div
                          key={user}
                          className="mb-2 flex items-center gap-3 rounded-2xl border border-white/5 p-4"
                        >
                          <span className="grid h-10 w-10 place-items-center rounded-xl bg-zinc-800 text-xs font-bold text-zinc-500">
                            {user[0].toUpperCase()}
                          </span>
                          <span className="flex-1">
                            <span className="block text-sm font-semibold">
                              {user}
                            </span>
                            <span className="block text-[10px] text-zinc-600">
                              Baneado por Luna · {index + 2}d
                            </span>
                          </span>
                          <button
                            onClick={() => {
                              setBannedUsers((users) =>
                                users.filter((name) => name !== user),
                              )
                              setNotice(`${user} fue desbaneado`)
                            }}
                            className="rounded-lg bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-400 hover:bg-emerald-500 hover:text-white"
                          >
                            Desbanear
                          </button>
                        </div>
                      ))}
                      {!bannedUsers.length && (
                        <div className="py-16 text-center text-zinc-600">
                          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-white/5">
                            <Shield />
                          </span>
                          <p className="text-sm">No hay usuarios baneados</p>
                        </div>
                      )}
                    </>
                  )}
                  {adminTab === "ownership" && (
                    <div className="max-w-2xl">
                      <div className="mb-5 grid h-14 w-14 place-items-center rounded-[18px] bg-amber-500/10 text-amber-400">
                        <Crown />
                      </div>
                      <p className="text-2xl font-extrabold">
                        Transferir ownership
                      </p>
                      <p className="mt-2 text-sm leading-6 text-zinc-500">
                        La otra persona obtendrá control completo del servidor.
                        Vos conservarás tu rol actual, pero dejarás de ser
                        propietario.
                      </p>
                      <div className="mt-6 rounded-2xl border border-amber-400/20 bg-amber-500/5 p-4">
                        <p className="text-sm font-bold text-amber-300">
                          Esta acción es sensible
                        </p>
                        <p className="mt-1 text-xs leading-5 text-zinc-500">
                          Solo el nuevo owner podrá devolverte la propiedad del
                          servidor.
                        </p>
                      </div>
                      <p className="mb-2 mt-6 text-xs font-bold text-zinc-500">
                        SELECCIONAR NUEVO OWNER
                      </p>
                      {["Luna", "Mateo", "Sofi"].map((name) => (
                        <button
                          key={name}
                          onClick={() =>
                            setConfirmAction({
                              type: "Transferir ownership a",
                              user: name,
                            })
                          }
                          className="mb-2 flex w-full items-center gap-3 rounded-2xl border border-white/5 p-3 text-left hover:bg-white/[0.025]"
                        >
                          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-700 text-sm font-bold">
                            {name[0]}
                          </span>
                          <span className="flex-1 text-sm font-semibold">
                            {name}
                          </span>
                          <Crown />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {confirmAction && (
          <div className="absolute inset-0 z-[70] grid place-items-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-[440px] rounded-[24px] border border-white/10 bg-[#22242d] p-6 shadow-2xl">
              <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-rose-500/10 text-rose-400">
                {confirmAction.type.includes("Transferir") ? (
                  <Crown />
                ) : confirmAction.type === "Banear" ? (
                  <Ban />
                ) : (
                  <UserMinus />
                )}
              </div>
              <p className="text-lg font-extrabold">
                {confirmAction.type} {confirmAction.user}
              </p>
              <p className="mt-2 text-sm leading-5 text-zinc-500">
                ¿Estás seguro? Esta acción afectará el acceso de este usuario al
                servidor.
              </p>
              <div className="mt-6 flex justify-end gap-2">
                <button
                  onClick={() => setConfirmAction(null)}
                  className="rounded-xl bg-white/5 px-5 py-3 text-sm font-bold hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => {
                    if (confirmAction.type === "Banear")
                      setBannedUsers((users) => [
                        ...users,
                        confirmAction.user.toLowerCase(),
                      ])
                    setNotice(`${confirmAction.type}: ${confirmAction.user}`)
                    setConfirmAction(null)
                  }}
                  className="rounded-xl bg-rose-500 px-5 py-3 text-sm font-bold hover:bg-rose-400"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        )}
        {notice && (
          <button
            onClick={() => setNotice("")}
            className="absolute bottom-6 left-1/2 z-[80] -translate-x-1/2 whitespace-nowrap rounded-xl border border-white/10 bg-zinc-800 px-4 py-2.5 text-xs font-semibold shadow-2xl"
          >
            {notice}
          </button>
        )}
      </section>
    </main>
  )
}
