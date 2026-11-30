"use client";

import { useRef } from "react";
import RadioIcon from "./RadioIcon";

export default function InfoModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="dn-key dn-info-button" aria-label="Sobre e autoria"
        onClick={() => dialog.current?.showModal()}>
        <RadioIcon name="info" size={22} /><span>Sobre e autoria</span>
      </button>
      <dialog ref={dialog} aria-labelledby="dn-about-title" className="dn-about">
        <header>
          <form method="dialog">
            <button className="dn-key" aria-label="Voltar ao player"><RadioIcon name="arrow-left" size={22} /></button>
          </form>
          <h2 id="dn-about-title">Sobre e autoria</h2>
        </header>
        <section className="dn-about-program" aria-labelledby="dn-about-program-title">
          <p className="dn-inscription">Dona da Noite / Os apresentadores</p>
          <h3 id="dn-about-program-title">Companhia de madrugada</h3>
          <div className="dn-postcard">
            <div className="dn-postcard-top">
              <div className="dn-brand">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/dona-da-noite/itatiaia.svg" alt="Itatiaia" width={76} height={18} />
              </div>
              <div className="dn-postcard-dial">
                <small>Programação da madrugada</small>
                <span>Todos os dias · 00h às 04h</span>
              </div>
            </div>
            <strong>Dona da Noite</strong>
            <div className="dn-postcard-credits">
              <figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/dona-da-noite/assinatura-tinelao.svg" alt="" width={145} height={50} />
                <figcaption>Gilberto de Veiga</figcaption>
              </figure>
              <figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/dona-da-noite/assinatura-gut.svg" alt="" width={119} height={47} />
                <figcaption>Gutemberg Gomes</figcaption>
              </figure>
            </div>
          </div>
          <p>Quem comanda o Dona da Noite é a dupla Gilberto de Veiga, o Tinelão, e Gutemberg Gomes, o Gut.</p>
          <p>Entre uma música e outra, os dois batem papo com quem está na escuta. A Oração do Dia também faz parte da madrugada.</p>
        </section>
        <section>
          <h3>Um aplicativo independente</h3>
          <p>Este aplicativo é um projeto independente e não oficial, sem vínculo com a Rede Itasat ou a Rádio Itatiaia.</p>
          <p>As gravações são de autoria do programa. Nomes, marcas e conteúdos pertencem aos respectivos titulares.</p>
        </section>
        <section>
          <h3>Como retomar a escuta</h3>
          <p>Toque em Continuar para voltar ao ponto salvo. Ele fica só neste dispositivo. Limpar os dados do app apaga o progresso.</p>
        </section>
      </dialog>
    </>
  );
}
