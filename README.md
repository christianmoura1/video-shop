# Video Shop 🎬

Sistema **open source (MIT)** que gera vídeo de venda animado para TikTok Shop **100% no navegador**: você cola a chave da sua IA e o link do produto, a IA estuda o produto e escreve o roteiro, e a página renderiza a animação em código (Canvas), narra, legenda e exporta o vídeo.

Sem servidor, sem build, sem dependências. Como a animação é desenhada em código — e não por um gerador de vídeo por IA — o arquivo não carrega marca de mídia gerada por IA.

## Como usar

1. Abra `index.html` no navegador (ou hospede a pasta, veja abaixo).
2. Escolha o provedor, cole a **sua chave de API** (fica só no `localStorage` do seu navegador e só é enviada ao provedor escolhido).
3. Cole o **link do produto** e/ou nome + descrição manual.
4. Clique em **Gerar vídeo** e aguarde a renderização em tempo real (~25s).
5. Baixe o vídeo e copie a descrição + hashtags prontas.

Sem chave? Clique em **Testar com exemplo** para ver a animação funcionando.

## Provedores de IA

Qualquer API compatível com OpenAI (`/chat/completions`). Presets incluídos:

| Provedor | Base URL | Modelo sugerido |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.0-flash` |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` |
| Grok / xAI | `https://api.x.ai/v1` | `grok-3-mini` |

Base URL e modelo são editáveis. Pegue a chave no painel do provedor (ex.: platform.openai.com → API keys). **Nunca compartilhe sua chave** nem cole em sites de terceiros — rode esta página localmente ou no seu próprio domínio.

### Narração

Se o provedor tiver API de voz compatível (`/audio/speech`, ex.: OpenAI `tts-1`), a narração em pt-BR é gerada e mixada no vídeo. Sem isso, o vídeo sai sem áudio e o roteiro aparece na página para você gravar ou narrar no CapCut/TikTok.

## Hospedar grátis (GitHub Pages)

1. Faça fork/clone deste repositório.
2. No GitHub: **Settings → Pages → Source: Deploy from a branch → main / (root)**.
3. Acesse `https://SEU-USUARIO.github.io/video-shop/`.

Também funciona em Vercel/Netlify arrastando a pasta, ou só abrindo o `index.html` no computador.

> ⚠️ Se hospedar publicamente, cada visitante usa a **própria** chave (guardada no navegador dele). Nunca embuta sua chave no código.

## Como funciona

1. **IA** recebe link/descrição e devolve JSON: nome, dor, roteiro de 6 cenas (gancho → problema → produto → mecanismo → resultado → CTA), descrição e 5 hashtags. O prompt embutido manda estudar o produto, não inventar preço, não garantir resultado e incluir aviso de segurança em produto químico.
2. **Canvas 1080×1920** desenha cada cena em código: título-gancho vermelho, cena colorida × diagrama azul-marinho do mecanismo, legenda dupla (palavra-chave + pílula), formas vetoriais genéricas com easing/parallax.
3. **MediaRecorder** captura o canvas a 30fps + áudio da narração e exporta MP4 (se o navegador suportar) ou WebM.

## Limitações honestas

- **CORS:** muitos sites de produto (incl. TikTok Shop) bloqueiam a leitura do link pelo navegador. Nesse caso, preencha nome + descrição manual — a IA trabalha a partir dela.
- **Narração depende do provedor:** só funciona onde houver `/audio/speech` compatível e a chave tiver acesso.
- **Animação genérica em código:** o desenho é cartoon vetorial gerado por regras, não 3D fotorrealista nem foto do produto real. O nome do produto aparece na embalagem genérica.
- **Renderização em tempo real:** leva o tempo do vídeo; não troque de aba durante a gravação.
- A qualidade do roteiro depende do modelo escolhido.

## Estrutura

```
index.html   página única
app.js       IA + renderizador Canvas + gravação/exportação
style.css    estilos
```

## Licença

MIT — use, modifique e distribua livremente. Veja [LICENSE](LICENSE).
