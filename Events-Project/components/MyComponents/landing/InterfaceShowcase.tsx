import Image from "next/image";
import { CalendarCheck, MapPinned, Smartphone } from "lucide-react";
import { REAL_UI_CAPTION } from "./DeviceFrames";
import styles from "./Landing.module.css";

const POINTS = [
  { Icon: MapPinned, title: "A cidade inteira, em um mapa", text: "Cada evento vira um pin, com distância e o caminho até lá." },
  { Icon: CalendarCheck, title: "Tudo o que importa no topo", text: "Quando, onde, quanto custa, agenda, comunidade e chat do evento." },
  { Icon: Smartphone, title: "Feito para a palma da mão", text: "Preço, salvar, compartilhar e a entrada sempre a um toque." },
] as const;

/**
 * "Por dentro": uma composição compacta com capturas reais (computador + celular) no lugar da antiga galeria
 * presa à rolagem. Estática, sem JS; as imagens ficam abaixo da dobra e carregam sob demanda.
 */
export function InterfaceShowcase() {
  return (
    <div className={styles.showcase}>
      <figure className={styles.showcaseStage}>
        <div className={styles.showcaseFrames}>
          <div className={styles.showcaseDesktop}>
            <Image
              src="/landing/descoberta-mapa.jpg"
              alt="Tela de descoberta do EventMap com a lista de eventos próximos em Campinas à esquerda e o mapa à direita, mostrando os pins e o cartão do evento selecionado"
              fill
              loading="lazy"
              sizes="(max-width: 960px) 92vw, 720px"
              className={styles.showcaseImage}
            />
          </div>
          <div className={styles.showcasePhone}>
            <Image
              src="/landing/evento-celular.jpg"
              alt="Página de um evento no celular, com o cartaz, o título e a barra fixa com o valor e os botões de salvar, compartilhar e ver acesso"
              fill
              loading="lazy"
              sizes="(max-width: 960px) 34vw, 220px"
              className={styles.showcaseImage}
            />
          </div>
        </div>
        <figcaption className={styles.showcaseCaption}>{REAL_UI_CAPTION}</figcaption>
      </figure>
      <ul className={styles.showcasePoints}>
        {POINTS.map(({ Icon, title, text }) => (
          <li key={title} className={styles.showcasePoint}>
            <span className={styles.showcaseIcon} aria-hidden="true"><Icon size={20} /></span>
            <span>
              <strong>{title}</strong>
              <span>{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
