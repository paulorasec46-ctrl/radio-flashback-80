export interface RadioStation {
  id: string;
  name: string;
  frequency: string;
  genre: string;
  tagline: string;
  streamUrl: string;
  origin: string;
  isCustom?: boolean;
  isStudio?: boolean;
}

export const CURATED_STATIONS: readonly RadioStation[] = [
  {
    id: "antena1-br",
    name: "Antena 1 Flashback",
    frequency: "94.7 FM",
    genre: "Clássicos & Internacional",
    tagline: "Sucessos internacionais e nostalgia suave direto do Brasil",
    streamUrl: "https://antenaone.crossradio.com.br/stream/1;",
    origin: "Brasil",
  },
  {
    id: "80s80s-hits",
    name: "80s80s Hits",
    frequency: "88.5 FM",
    genre: "Pop & Clássicos 80",
    tagline: "Os maiores sucessos que marcaram a década de 1980",
    streamUrl: "https://streams.80s80s.de/web/mp3-192/streams.80s80s.de/",
    origin: "Alemanha",
  },
  {
    id: "80s80s-love",
    name: "80s80s Love",
    frequency: "91.3 FM",
    genre: "Românticas & Baladas",
    tagline: "Baladas lentas e trilhas apaixonantes para relaxar",
    streamUrl: "https://streams.80s80s.de/love/mp3-192/streams.80s80s.de/",
    origin: "Alemanha",
  },
  {
    id: "181-lite80s",
    name: "Lite 80s Suave",
    frequency: "96.9 FM",
    genre: "Soft Pop & Tranquila",
    tagline: "Som calmo e aconchegante dos anos 80 sem pressa",
    streamUrl: "https://listen.181fm.com/181-lite80s_128k.mp3",
    origin: "EUA",
  },
  {
    id: "80s80s-rock",
    name: "80s80s Classic Rock",
    frequency: "101.7 FM",
    genre: "Rock Anos 80",
    tagline: "Guitarras clássicas, arena rock e hinos inesquecíveis",
    streamUrl: "https://streams.80s80s.de/rock/mp3-192/streams.80s80s.de/",
    origin: "Alemanha",
  },
  {
    id: "80s80s-wave",
    name: "80s80s New Wave",
    frequency: "104.3 FM",
    genre: "New Wave & Synthpop",
    tagline: "Sintetizadores analógicos, pós-punk e eletropop vintage",
    streamUrl: "https://streams.80s80s.de/wave/mp3-192/streams.80s80s.de/",
    origin: "Alemanha",
  },
  {
    id: "80s80s-italo",
    name: "80s80s Italo Disco",
    frequency: "106.1 FM",
    genre: "Disco & Pista 80",
    tagline: "Batidas retrô dançantes das discotecas europeias",
    streamUrl: "https://streams.80s80s.de/italodisco/mp3-192/streams.80s80s.de/",
    origin: "Alemanha",
  },
  {
    id: "181-awesome80s",
    name: "Awesome 80s FM",
    frequency: "107.9 FM",
    genre: "Flashback Total",
    tagline: "Seleção contínua de pop, rock e clássicos das rádios FM",
    streamUrl: "https://listen.181fm.com/181-awesome80s_128k.mp3",
    origin: "EUA",
  },
];
