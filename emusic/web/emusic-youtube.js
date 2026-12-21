/* Official YouTube IFrame API, one visible top-level embed. No proxy or media extraction. */
(function () {
  'use strict';
  const sessions = new Map();
  let api;
  function loadApi() {
    if (window.YT && typeof window.YT.Player === 'function') return Promise.resolve(window.YT);
    if (api) return api;
    api = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      const timer = setTimeout(() => reject(new Error('YouTube API timeout')), 18000);
      window.onYouTubeIframeAPIReady = function () {
        try { if (typeof previous === 'function') previous(); } finally {
          clearTimeout(timer); resolve(window.YT);
        }
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => { clearTimeout(timer); reject(new Error('YouTube API unavailable')); };
      document.head.appendChild(tag);
    });
    return api;
  }
  const errorText = {
    2: 'Link YouTube không hợp lệ.',
    5: 'YouTube không phát được video trong trình duyệt này.',
    100: 'Video đã bị xóa hoặc đặt riêng tư.',
    101: 'Chủ video không cho phép phát nhúng.',
    150: 'Chủ video không cho phép phát nhúng.',
    153: 'YouTube không nhận diện được trang nhúng. Hãy mở video trực tiếp trên YouTube.'
  };
  function mount(frame,key,id) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error('Invalid YouTube ID');
    close(key);
    const session = {frame,ready:false,player:null,error:null,state:-1,blocked:false};
    sessions.set(key,session);
    frame.id = key;
    frame.title = 'YouTube video';
    frame.style.cssText = 'display:block;width:100%;height:100%;border:0;background:#000';
    frame.setAttribute('allow','accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share');
    frame.setAttribute('allowfullscreen','');
    frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
    const params = new URLSearchParams({enablejsapi:'1',origin:window.location.origin,playsinline:'1',controls:'1',autoplay:'0',rel:'0'});
    frame.src = 'https://www.youtube.com/embed/' + id + '?' + params.toString();
    loadApi().then(async YT => {
      // Flutter creates the element before attaching it to the DOM.
      for (let i=0;i<60 && !frame.isConnected;i++) {
        if (sessions.get(key)!==session) return;
        await new Promise(r=>setTimeout(r,50));
      }
      if (sessions.get(key)!==session) return;
      if (!frame.isConnected) throw new Error('Player not mounted');
      session.player = new YT.Player(frame,{
        events:{
          onReady(e) { if (sessions.get(key)===session) { session.player=e.target;session.ready=true;session.error=null; } },
          onStateChange(e) { session.state=e.data; if(e.data===1){session.error=null;session.blocked=false;} },
          onAutoplayBlocked() { session.blocked=true; },
          onError(e) { session.error=errorText[e.data] || ('YouTube lỗi '+e.data); }
        }
      });
    }).catch(()=>{if(sessions.get(key)===session)session.error='Không kết nối được API YouTube. Hãy thử nút phát trên video hoặc tải lại trang.';});
  }
  function snapshot(key) {
    const s=sessions.get(key);
    if(!s)return JSON.stringify({ready:false});
    let t=0,d=0,state=s.state;
    if(s.ready && s.player) {
      try { t=Number(s.player.getCurrentTime())||0; d=Number(s.player.getDuration())||0; state=s.player.getPlayerState(); } catch (_) {}
    }
    return JSON.stringify({ready:s.ready,playing:state===1,buffering:state===3,timeMs:Math.round(t*1000),durationMs:Math.round(d*1000),
      error:s.error || (s.blocked?'Trình duyệt chặn phát tự động. Bấm nút Play trực tiếp trên video.':null)});
  }
  function command(key,name,ms) {
    const s=sessions.get(key);
    if(!s || !s.ready || !s.player)return false;
    try {
      if(name==='play'){s.blocked=false;s.player.playVideo();}
      else if(name==='pause')s.player.pauseVideo();
      else if(name==='seek')s.player.seekTo(Math.max(0,ms/1000),true);
      else return false;
      return true;
    } catch (_) {return false;}
  }
  function close(key) {
    const s=sessions.get(key);
    if(!s)return;
    sessions.delete(key);
    if(s.player){try{s.player.stopVideo();s.player.destroy();}catch(_){}}
  }
  window.eMusicVideo={mount,snapshot,command,close};
})();
