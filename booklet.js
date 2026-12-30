(function(){
	const elementIdPrefix='data-booklet';
	let elementCount=0;

	class DataBooklet extends HTMLElement{
		constructor(){
			super();
			this._initialized=false;
			this._open=false;
		}

		connectedCallback(){
			if(!this._initialized){
				this._initialized=true;
				const id=`${elementIdPrefix}-${++elementCount}`;
				const title=this.dataset.title||'Data booklet';
				const toggleLabel=this.dataset.toggleLabel||'Data booklet';
				const closeLabel=this.dataset.closeLabel||'Close booklet';
				this.innerHTML=`
				<button class="booklet-toggle" id="${id}-toggle" type="button"
					aria-controls="${id}-panel" aria-expanded="false" aria-label="${toggleLabel}">
					<svg class="booklet-toggle-icon" viewBox="0 0 24 24" aria-hidden="true">
						<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/>
						<path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5v-16Z"/>
					</svg>
					<span class="booklet-toggle-label">${toggleLabel}</span>
				</button>
				<aside class="booklet-panel" id="${id}-panel" aria-labelledby="${id}-title"
					aria-hidden="true" tabindex="-1" inert>
					<header class="booklet-header">
						<div class="booklet-header-top">
							<div>
								<div class="eyebrow">Reference</div>
								<h2 id="${id}-title">${title}</h2>
							</div>
							<button class="booklet-close" type="button" aria-label="${closeLabel}">
								<svg viewBox="0 0 24 24" aria-hidden="true">
									<path d="M6 6l12 12M18 6L6 18"/>
								</svg>
							</button>
						</div>
						<label class="booklet-section-jump">
							<span>Jump to section</span>
							<select aria-label="Jump to data booklet section">
								<option value="">Choose a section</option>
							</select>
						</label>
					</header>
					<div class="booklet-content">
						<p class="booklet-status" role="status">Loading reference…</p>
						<div class="booklet-sections"></div>
					</div>
				</aside>`;
				this._toggle=this.querySelector('.booklet-toggle');
				this._panel=this.querySelector('.booklet-panel');
				this._status=this.querySelector('.booklet-status');
				this._sections=this.querySelector('.booklet-sections');
				this._close=this.querySelector('.booklet-close');
				this._jump=this.querySelector('.booklet-section-jump select');
				this._toggleLabelElement=this.querySelector('.booklet-toggle-label');
				this._toggleLabel=toggleLabel;
				this._closeLabel=closeLabel;
				this._toggle.addEventListener('click',()=>this.setOpen(!this._open));
				this._close.addEventListener('click',()=>{
					this.setOpen(false);
					this._toggle.focus();
				});
				this._jump.addEventListener('change',()=>this._jumpToSection(this._jump.value));
				this._escapeHandler=event=>{
					if(event.key==='Escape'&&this._open){
						this.setOpen(false);
						this._toggle.focus();
					}
				};
				this.setOpen(false);
			}
			document.addEventListener('keydown',this._escapeHandler);
		}

		disconnectedCallback(){
			document.removeEventListener('keydown',this._escapeHandler);
		}

		setOpen(open){
			this._open=open;
			this._toggle.classList.toggle('is-open',open);
			this._panel.classList.toggle('is-open',open);
			this._toggle.setAttribute('aria-expanded',String(open));
			this._toggle.setAttribute('aria-label',open?this._closeLabel:this._toggleLabel);
			this._toggleLabelElement.textContent=this._toggleLabel;
			this._panel.setAttribute('aria-hidden',String(!open));
			if(open){
				this._panel.removeAttribute('inert');
				this._close.focus();
			}else{
				this._panel.setAttribute('inert','');
			}
		}

		setItems(items,options={}){
			if(!Array.isArray(items))throw new TypeError('DataBooklet items must be an array');
			const groupKey=options.groupKey||'section';
			const itemKey=options.itemKey||'item';
			const renderItem=options.renderItem||((item,target)=>{
				target.textContent=String(item[itemKey]??'');
			});
			const formatLabel=options.formatLabel||this._formatLabel;
			const grouped=new Map();
			items.forEach(item=>{
				const group=String(item[groupKey]??'');
				if(!grouped.has(group))grouped.set(group,[]);
				grouped.get(group).push(item);
			});
			this._sections.replaceChildren();
			this._jump.replaceChildren(new Option('Choose a section',''));
			grouped.forEach((groupItems,group)=>{
				const section=document.createElement('section');
				section.className='booklet-section';
				section.id=`${this._panel.id}-section-${this._jump.options.length-1}`;
				const badge=document.createElement('span');
				badge.className='booklet-section-badge';
				badge.textContent=formatLabel(group);
				const itemsList=document.createElement('ol');
				itemsList.className='booklet-equations';
				groupItems.forEach(item=>{
					const listItem=document.createElement('li');
					listItem.className='booklet-equation';
					renderItem(item,listItem);
					itemsList.append(listItem);
				});
				section.append(badge,itemsList);
				this._sections.append(section);
				this._jump.add(new Option(formatLabel(group),section.id));
			});
			this._status.classList.add('hidden');
		}

		setEquations(equations){
			if(!Array.isArray(equations))throw new TypeError('Equations must be an array');
			if(!window.katex){
				this._pendingEquations=equations;
				if(document.readyState==='loading'){
					if(!this._katexReadyHandler){
						this._katexReadyHandler=()=>{
							if(window.katex)this._renderEquations(this._pendingEquations);
							else this.setError('Unable to load the equation renderer.');
						};
						document.addEventListener('DOMContentLoaded',this._katexReadyHandler,{once:true});
					}
				}else{
					this.setError('Unable to load the equation renderer.');
				}
				return;
			}
			this._renderEquations(equations);
		}

		_renderEquations(equations){
			this.setItems(equations,{
				groupKey:'section',
				renderItem(card,item){
					window.katex.render(card.eq,item,{displayMode:true,throwOnError:false});
				}
			});
		}

		async loadEquations(source='./equations.json'){
			try{
				const response=await fetch(source);
				if(!response.ok)throw new Error(`HTTP ${response.status}`);
				const equations=await response.json();
				if(!Array.isArray(equations)||equations.length===0){
					throw new Error('equations.json must contain a non-empty array');
				}
				this.setEquations(equations);
			}catch(error){
				console.error('Unable to load the data booklet:',error);
				this.setError('Unable to load the data booklet.');
			}
		}

		setError(message){
			this._sections.replaceChildren();
			this._status.textContent=message;
			this._status.classList.remove('hidden');
		}

		_jumpToSection(sectionId){
			if(!sectionId)return;
			const section=this._sections.querySelector(`#${CSS.escape(sectionId)}`);
			const content=this._panel.querySelector('.booklet-content');
			if(!section||!content)return;
			const sectionTop=section.getBoundingClientRect().top;
			const contentTop=content.getBoundingClientRect().top;
			content.scrollTo({
				top:content.scrollTop+sectionTop-contentTop-12,
				behavior:'smooth'
			});
		}

		_formatLabel(section){
			const match=section.match(/^([A-E])(\d+)(?:\s*:\s*(.+))?$/);
			return match?`${match[1]}.${match[2]}${match[3]?` ${match[3]}`:''}`:section;
		}
	}

	customElements.define('data-booklet',DataBooklet);
})();
