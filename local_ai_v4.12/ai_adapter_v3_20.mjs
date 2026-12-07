export function createWllamaEngine(callbacks) {
  let instance;
  let disposed = false;
  let busy = false;
  let controller, settled=Promise.resolve(), closing;
  function abort(){controller?.abort();}

  async function draftTokens(messages){
    // Encode delimiters separately so literal control strings inside evidence stay ordinary text.
    const ids=[];
    for(const m of messages){
      ids.push(...await instance.tokenize('<|im_start|>'+m.role+'\n'));
      ids.push(...await instance.tokenize(m.content,{parseSpecial:false}));
      ids.push(...await instance.tokenize('<|im_end|>\n'));
    }
    ids.push(...await instance.tokenize('<|im_start|>assistant\n<think>\n\n</think>\n\n'));
    return ids;
  }
  return {
    abort,
    dispose() {
      if(closing)return closing;
      disposed=true;abort();
      closing=settled.then(async()=>{if(instance)await instance.exit();instance=null;});
      return closing;
    },
    async request(message) {
      if (disposed || busy) throw Error('엔진이 종료되었거나 실행 중입니다.');
      busy = true;
      let release;
      settled=new Promise(r=>{release=r;});controller=new AbortController();
      try {
        if (message.type === 'load') {
          if (!message.file&&!message.url) throw Error('GGUF 모델 경로가 없습니다.');
          if (!globalThis.crossOriginIsolated) throw Error('HTML을 VS Code Live Server로 연 로컬 주소에서 다시 시도하세요. 공유 메모리가 필요합니다.');
          if(message.file){const header=new Uint8Array(await message.file.slice(0,4).arrayBuffer());if(String.fromCharCode(...header)!=='GGUF')throw Error('GGUF 형식의 모델 파일이 필요합니다.');}else{const r=await fetch(message.url,{method:'HEAD',signal:controller.signal});if(!r.ok||Number(r.headers.get('content-length'))<1000000000)throw Error('상위 폴더의 Qwen3-8B-Q4_K_M.gguf 파일을 확인하세요.');}
          const { Wllama } = await import('./vendor/wllama/index.js');
          if (disposed) throw Error('중단');
          const wasm = new URL('./vendor/wllama/wasm/wllama.wasm', import.meta.url).href;
          instance = new Wllama({default: wasm});
          const start = performance.now();
          const params={n_threads:3,n_ctx:4096,n_gpu_layers:0,default_template_kwargs:{enable_thinking:false}};if(message.url)await instance.loadModelFromUrl(message.url,params);else await instance.loadModel([message.file],params);
          if (disposed) throw Error('중단');
          const threads = instance.getNumThreads();
          if (threads !== 3) throw Error('wllama가 CPU 3스레드를 활성화하지 못했습니다.');
          const metadata = instance.getModelMetadata().meta;
          if (metadata['general.architecture'] !== 'qwen3') throw Error('Qwen3 계열 GGUF 파일을 선택하세요.');
          if(String(metadata['general.size_label']).toUpperCase()!==message.size || Number(metadata['general.file_type'])!==15)throw Error('선택 구성과 일치하는 Qwen3 '+message.size+' Q4_K_M GGUF를 선택하세요.');
          callbacks.diag('모델: ' + (metadata['general.name'] || message.file?.name || 'Qwen3 8B') + ' / 비추론 모드');
          callbacks.diag(`GGUF 초기화 ${((performance.now() - start) / 1000).toFixed(2)}초 / ${threads}스레드`);
          return;
        }
        if(message.type==='count'&&instance)return (await draftTokens(message.messages)).length;
        if (message.type !== 'run' || !instance) throw Error('GGUF 모델을 먼저 준비하세요.');
        const start = performance.now();
        const ids=message.finalDraft?await draftTokens(message.messages):null;
        if(message.checkContext){
          const tokens=ids??await instance.tokenize(message.messages.map(m=>m.content).join('\n'));
          callbacks.progress?.({stage:'입력 확인',contentTokens:tokens.length});
          if(controller.signal.aborted)throw Error('사용자 중단');
          if(tokens.length+message.limit+(ids?0:128)>4096)throw Error('컨텍스트 예산을 초과합니다. 근거 편집에서 발췌 범위를 줄여 주세요.');
        }
        const output = [];
        callbacks.progress?.({stage:'프롬프트 처리 · 첫 출력 대기'});
        const options={
          messages: message.messages, max_tokens: message.limit, temperature: 0,
          stream: true, stream_options: {include_usage: true}, timings_per_token: true, ...(message.responseFormat ? {response_format:message.responseFormat} : {}), abortSignal: controller.signal
        };
        let stream;
        if(message.finalDraft){
          const prompt=ids;
          if(prompt.length+message.limit>4096)throw Error('컨텍스트 예산 초과');
          delete options.messages;
          stream=await instance.createCompletion({...options,prompt,n_predict:message.limit,stop:['<|im_end|>','<|im_start|>']});
        }else stream=await instance.createChatCompletion(options);
        let finishReason;
        let firstText;
        let usage;
        let timings;
        for await (const chunk of stream) {
          usage = chunk.usage ?? (chunk.stop&&chunk.tokens_predicted!=null?{prompt_tokens:ids?.length??chunk.tokens_evaluated,completion_tokens:chunk.tokens_predicted}:usage);
          timings = chunk.timings ?? timings;
          const n=chunk.timings?.predicted_n??chunk.usage?.completion_tokens;
          const part = chunk.choices?.[0];
          if(n!=null||chunk.content||part?.text||part?.delta?.content||part?.delta?.reasoning_content){
            callbacks.progress?.({stage:'답변 생성',...(n!=null?{generatedTokens:n}:{}),...(chunk.timings?{timings:chunk.timings}:{})});
          }
          const piece=part?.delta?.content??part?.text??chunk.content;
          if (piece) {
            firstText ??= performance.now();
            output.push(piece);
            callbacks.text(piece);
          }
          if (part?.finish_reason) finishReason = part.finish_reason;
          if(chunk.stop)finishReason=chunk.stopped_limit||chunk.stop_type==='limit'?'length':'stop';
        }
        if (disposed) throw Error('중단');
        const answer = output.join('');
        if (!answer.trim()) throw Error('GGUF 응답 없음');
        const elapsed = (performance.now() - start) / 1000;
        callbacks.diag(`AI 처리 ${elapsed.toFixed(2)}초 / 종료 ${finishReason || '미제공'}`);
        if (usage) callbacks.diag(`토큰 입력 ${usage.prompt_tokens} / 출력 ${usage.completion_tokens}`);
        if (timings?.prompt_ms != null && timings?.predicted_ms != null) {
          callbacks.diag(`프롬프트 ${(timings.prompt_ms / 1000).toFixed(2)}초 / 생성 ${(timings.predicted_ms / 1000).toFixed(2)}초 / ${timings.predicted_per_second?.toFixed(2) ?? '미제공'}토큰/초`);
        }
        return [{generated_text: answer, finish_reason: finishReason, usage, timings, elapsed,
          first_text_seconds: (firstText - start) / 1000}];
      } finally {
        busy = false;
        controller=null;release();
      }
    }
  };
}
