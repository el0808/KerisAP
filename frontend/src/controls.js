const btn=(key,value,body,on,extra='')=>`<button type="button" data-do="${key}" data-v="${value}" ${on===undefined?'':'aria-pressed="'+on+'"'} ${extra}>${body}</button>`
const toggle=(text,key,val)=>`<label class="row ${key}"><span>${text}</span><span class="stateLabel" aria-hidden="true">${val?'开':'关'}</span><input type="checkbox" role="switch" class="sw" data-field="${key}" ${val?'checked':''}></label>`
function group(html){return '<div class="group">'+html+'</div>'}
function pair(name,html){return '<div class="pair"><h2>'+name+'</h2>'+html+'</div>'}
export {btn,toggle,group,pair}
