(function(){
	const elementIdPrefix='data-booklet';
	let elementCount=0;

	class DataBooklet extends HTMLElement{
		constructor(){
			super();
			this._initialized=false;
			this._open=false;
			this._equations=null;
			this._referenceSections=null;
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
				void this.loadReferenceData();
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

		async loadReferenceData(source='./booklet-reference.json'){
			try{
				const response=await fetch(source);
				if(!response.ok)throw new Error(`HTTP ${response.status}`);
				const sections=await response.json();
				const validCell=cell=>typeof cell==='string'||(cell&&typeof cell.math==='string');
				const validBlock=block=>{
					if(block.type==='label')return typeof block.text==='string'&&block.text.trim();
					if(block.type==='vector')return true;
					if(block.type==='uncertainty')return Array.isArray(block.rows)&&block.rows.length>0&&block.rows.every(row=>
						row&&typeof row.if==='string'&&typeof row.then==='string'
					);
					if(block.type==='constants')return Array.isArray(block.rows)&&block.rows.length>0&&block.rows.every(row=>
						row&&typeof row.label==='string'&&typeof row.symbol==='string'&&typeof row.value==='string'
					);
					if(block.type!== 'table'||!Array.isArray(block.columns)||block.columns.length===0||
						!block.columns.every(column=>typeof column==='string')||
						!Array.isArray(block.rows)||block.rows.length===0)return false;
					return block.rows.every(row=>Array.isArray(row)&&row.length===block.columns.length&&row.every(validCell));
				};
				if(!Array.isArray(sections)||sections.length===0||!sections.every(section=>
					typeof section.title==='string'&&section.title.trim()&&
					Array.isArray(section.blocks)&&section.blocks.length>0&&section.blocks.every(validBlock)
				)){
					throw new Error('booklet-reference.json contains invalid section data');
				}
				this._referenceSections=sections;
				this._renderBooklet();
			}catch(error){
				console.error('Unable to load additional data booklet sections:',error);
				this.setError('Unable to load the data booklet.');
			}
		}

		_renderEquations(equations){
			this._equations=equations;
			this._renderBooklet();
		}

		_renderBooklet(){
			if(!this._referenceSections||!this._equations||!window.katex)return;
			this._sections.replaceChildren();
			this._jump.replaceChildren(new Option('Choose a section',''));
			this._referenceSections.forEach(section=>this._renderReferenceSection(section));

			const grouped=new Map();
			this._equations.forEach(card=>{
				if(!grouped.has(card.section))grouped.set(card.section,[]);
				grouped.get(card.section).push(card);
			});
			grouped.forEach((cards,sectionName)=>{
				const section=this._createSection(sectionName);
				if(sectionName==='B5: Current and Circuits'){
					this._renderCircuitSection(section,cards);
					return;
				}
				const equationsList=document.createElement('ol');
				equationsList.className='booklet-equations';
				cards.forEach(card=>{
					const item=document.createElement('li');
					item.className='booklet-equation';
					window.katex.render(card.eq,item,{displayMode:true,throwOnError:false});
					equationsList.append(item);
				});
				section.append(equationsList);
			});
			this._status.classList.add('hidden');
		}

		_createSection(title){
			const section=document.createElement('section');
			section.className='booklet-section';
			section.id=`${this._panel.id}-section-${this._jump.options.length-1}`;
			const label=this._formatLabel(title);
			const badge=document.createElement('span');
			badge.className='booklet-section-badge';
			badge.textContent=label;
			section.append(badge);
			this._sections.append(section);
			this._jump.add(new Option(label,section.id));
			return section;
		}

		_renderReferenceSection(data){
			const section=this._createSection(data.title);
			data.blocks.forEach(block=>{
				if(block.type==='label'){
					const label=document.createElement('h3');
					label.className='booklet-reference-label';
					label.textContent=block.text;
					section.append(label);
				}else if(block.type==='vector'){
					this._appendVectorDiagram(section);
				}else if(block.type==='uncertainty'){
					this._appendUncertaintyRows(section,block);
				}else if(block.type==='constants'){
					this._appendConstantRows(section,block);
				}else{
					this._appendTable(section,block);
				}
			});
		}

		_appendTable(section,data){
			const table=document.createElement('table');
			table.className=`booklet-data-table booklet-data-table-${data.columns.length}${data.className?` booklet-data-table-${data.className}`:''}`;
			if(data.header){
				const head=document.createElement('thead');
				const headerRow=document.createElement('tr');
				data.columns.forEach(column=>{
					const cell=document.createElement('th');
					cell.scope='col';
					cell.textContent=column;
					headerRow.append(cell);
				});
				head.append(headerRow);
				table.append(head);
			}
			const body=document.createElement('tbody');
			data.rows.forEach(row=>{
				const tableRow=document.createElement('tr');
				row.forEach((value,index)=>{
					const cell=document.createElement(index===0?'th':'td');
					if(index===0)cell.scope='row';
					if(typeof value==='string'){
						cell.textContent=value;
					}else{
						cell.className='booklet-math';
						if(value.prefix){
							const prefix=document.createElement('span');
							prefix.className='booklet-math-prefix';
							prefix.textContent=value.prefix;
							cell.append(prefix);
						}
						const math=document.createElement('span');
						cell.append(math);
						window.katex.render(value.math,math,{throwOnError:false});
					}
					tableRow.append(cell);
				});
				body.append(tableRow);
			});
			table.append(body);
			section.append(table);
		}

		_appendUncertaintyRows(section,data){
			const list=document.createElement('div');
			list.className='booklet-single-column booklet-uncertainties';
			data.rows.forEach(row=>{
				const item=document.createElement('div');
				item.className='booklet-single-row booklet-uncertainty-row';
				const ifLabel=document.createElement('strong');
				ifLabel.textContent='If:';
				const ifMath=document.createElement('span');
				window.katex.render(row.if,ifMath,{throwOnError:false});
				const thenLabel=document.createElement('strong');
				thenLabel.textContent='then:';
				const thenMath=document.createElement('span');
				window.katex.render(row.then,thenMath,{throwOnError:false});
				item.append(ifLabel,ifMath,thenLabel,thenMath);
				list.append(item);
			});
			section.append(list);
		}

		_appendConstantRows(section,data){
			const list=document.createElement('div');
			list.className='booklet-single-column booklet-constants';
			data.rows.forEach(row=>{
				const item=document.createElement('div');
				item.className='booklet-single-row booklet-constant-row';
				const label=document.createElement('span');
				label.textContent=row.label;
				const symbol=document.createElement('span');
				const value=document.createElement('span');
				window.katex.render(row.symbol,symbol,{throwOnError:false});
				window.katex.render(row.value,value,{throwOnError:false});
				const heading=document.createElement('div');
				heading.className='booklet-constant-heading';
				heading.append(label,symbol);
				item.append(heading,value);
				list.append(item);
			});
			section.append(list);
		}

		_appendVectorDiagram(section){
			const diagram=document.createElement('div');
			diagram.className='booklet-vector-diagram';
			diagram.innerHTML=`
				<div class="booklet-vector-canvas">
				<svg viewBox="0 0 320 180" role="img" aria-label="Vector A with horizontal component A H and vertical component A V">
					<defs><marker id="${this._panel.id}-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker></defs>
					<path class="booklet-vector-axis" d="M60 145H245" marker-end="url(#${this._panel.id}-arrow)"/>
					<path class="booklet-vector-axis" d="M60 145V45" marker-end="url(#${this._panel.id}-arrow)"/>
					<path class="booklet-vector-main" d="M60 145L240 45" marker-end="url(#${this._panel.id}-arrow)"/>
					<path class="booklet-vector-dashed" d="M240 145V45"/>
					<path class="booklet-vector-dashed" d="M60 145H240"/>
					<path class="booklet-vector-angle" d="M95 145A35 35 0 0 0 90.6 128"/>
				</svg>
				<div class="booklet-vector-label booklet-vector-label-a"><span class="booklet-vector-math-a"></span></div>
				<div class="booklet-vector-label booklet-vector-label-av"><span class="booklet-vector-math-av"></span></div>
				<div class="booklet-vector-label booklet-vector-label-ah"><span class="booklet-vector-math-ah"></span></div>
				<div class="booklet-vector-label booklet-vector-label-angle"><span class="booklet-vector-math-angle"></span></div>
				</div>`;
			window.katex.render('A',diagram.querySelector('.booklet-vector-math-a'),{throwOnError:false});
			window.katex.render('A_V',diagram.querySelector('.booklet-vector-math-av'),{throwOnError:false});
			window.katex.render('A_H',diagram.querySelector('.booklet-vector-math-ah'),{throwOnError:false});
			window.katex.render('\\theta',diagram.querySelector('.booklet-vector-math-angle'),{throwOnError:false});
			section.append(diagram);
		}

		_renderCircuitSection(section,cards){
			const circuitRows=[
				{quantity:'Current',series:'Current in a series circuit.',parallel:'Current in a parallel circuit.'},
				{quantity:'Potential difference',series:'Potential difference in a series circuit.',parallel:'Potential difference in a parallel circuit.'},
				{quantity:'Equivalent resistance',series:'Equivalent resistance in series.',parallel:'Equivalent resistance in parallel.'},
			];
			const byDescription=new Map(cards.map(card=>[card.description,card]));
			const required=circuitRows.flatMap(row=>[row.series,row.parallel]);
			if(required.some(description=>!byDescription.has(description))){
				throw new Error('Circuit equations are missing from the data booklet source.');
			}
			const circuitCards=new Set(required.map(description=>byDescription.get(description)));
			const generalList=document.createElement('ol');
			generalList.className='booklet-equations booklet-circuit-general';
			cards.filter(card=>!circuitCards.has(card)).forEach(card=>{
				const item=document.createElement('li');
				item.className='booklet-equation';
				window.katex.render(card.eq,item,{displayMode:true,throwOnError:false});
				generalList.append(item);
			});
			section.append(generalList);
			['series','parallel'].forEach(circuitType=>{
				const split=document.createElement('div');
				split.className='booklet-circuit-split';
				const heading=document.createElement('h3');
				heading.textContent=`${circuitType[0].toUpperCase()}${circuitType.slice(1)} circuits`;
				const list=document.createElement('ol');
				list.className='booklet-equations';
				circuitRows.forEach(row=>{
					const item=document.createElement('li');
					item.className='booklet-equation';
					window.katex.render(byDescription.get(row[circuitType]).eq,item,{displayMode:true,throwOnError:false});
					list.append(item);
				});
				split.append(heading,list);
				section.append(split);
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
			this._jump.replaceChildren(new Option('Choose a section',''));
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
