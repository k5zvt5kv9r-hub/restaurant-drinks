const SUPABASE_URL = "https://pvemdimpavlmrtqcmjxy.supabase.co";
const SUPABASE_KEY = "sb_publishable_o1QS8HwMKpwS7em6rzvYJQ_SmdHP_7Y";
const EDIT_PIN = "2528";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById("app");
let recipes = [];
let activeTab = "cocktails";
let selectedDrink = null;
let editingEnabled = false;
let showingLog = false;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function normalise(row) {
  return {...row, steps: Array.isArray(row.steps) ? row.steps : [], note: row.note || "", image: row.image || ""};
}
async function loadRecipes() {
  const {data, error} = await db.from("recipes").select("*").order("name");
  if (error) throw error;
  if (!data.length && Array.isArray(window.DRINKS) && window.DRINKS.length) {
    const seed = window.DRINKS.map(d => ({name:d.name, category:d.category, image:d.image, steps:d.steps, note:d.note || ""}));
    const {data: inserted, error: seedError} = await db.from("recipes").insert(seed).select();
    if (seedError) throw seedError;
    recipes = inserted.map(normalise);
  } else {
    recipes = data.map(normalise);
  }
  render();
}
function render() {
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === activeTab));
  if (showingLog) return renderLog();
  if (selectedDrink) return renderDetail();
  const items = recipes.filter(d => d.category === activeTab);
  if (!items.length) {
    app.innerHTML = '<section class="empty"><strong>' + (activeTab === "classics" ? "Classic Cocktails" : "No recipes yet") + '</strong><p>' + (activeTab === "classics" ? "No recipes added yet. This section is ready for future additions." : "No drinks in this category yet.") + '</p>' + (editingEnabled ? '<button class="action-button" id="add-empty">Add a recipe</button>' : '') + '</section>';
    document.getElementById("add-empty")?.addEventListener("click", () => editRecipe(null));
    return;
  }
  app.innerHTML = '<div class="section-head"><h2>' + (activeTab === "cocktails" ? "Cocktails" : activeTab === "mocktails" ? "Mocktails" : "Classic Cocktails") + '</h2><span class="count">' + items.length + ' drinks</span></div>' +
    '<div class="grid">' + items.map(d => '<article class="drink-card" data-id="' + esc(d.id) + '"><img src="' + esc(d.image) + '" alt="' + esc(d.name) + '"><div class="card-copy"><h3>' + esc(d.name) + ' <span class="arrow">›</span></h3><p>View preparation instructions</p></div></article>').join("") + '</div>' +
    (editingEnabled ? '<button class="action-button add-recipe" id="add-recipe">+ Add recipe</button>' : '');
  app.querySelectorAll(".drink-card").forEach(card => card.addEventListener("click", () => {
    selectedDrink = recipes.find(d => d.id === card.dataset.id);
    render();
  }));
  document.getElementById("add-recipe")?.addEventListener("click", () => editRecipe(null));
}
function renderDetail() {
  const d = selectedDrink;
  app.innerHTML = '<section class="detail"><button class="back" id="back">← Back to ' + esc(d.category) + '</button><img src="' + esc(d.image) + '" alt="' + esc(d.name) + '">' +
    '<div class="detail-title"><h2>' + esc(d.name) + '</h2><span class="pill">' + (d.category === "cocktails" ? "Cocktail" : d.category === "mocktails" ? "Mocktail" : "Classic cocktail") + '</span></div>' +
    '<h3>Preparation</h3>' + (editingEnabled
      ? '<p class="edit-hint">Tap the instructions and edit them directly. Keep each instruction on its own line.</p><textarea class="inline-recipe-editor" id="recipe-steps" aria-label="Recipe instructions" rows="' + Math.max(5, d.steps.length + 1) + '">' + esc(d.steps.join("\n")) + '</textarea><button class="action-button save-inline" id="save-steps">Save changes</button>'
      : (d.steps.length ? '<ol class="steps">' + d.steps.map((s,i) => '<li><span class="num">' + (i+1) + '</span><span>' + esc(s) + '</span></li>').join("") + '</ol>' : '<p>Instructions have not been added yet.</p>')) +
    '<div class="note">' + esc(d.note || "Check the restaurant's approved recipe before service.") + '<br>Measurements: 1 = 1 shot, unless otherwise specified.</div>' +
    (editingEnabled ? '<div class="detail-actions"><button class="action-button danger" id="delete-current">Delete recipe</button></div>' : '') + '</section>';
  document.getElementById("back").addEventListener("click", () => { selectedDrink = null; render(); });
  document.getElementById("save-steps")?.addEventListener("click", async () => {
    const editor = document.getElementById("recipe-steps");
    const button = document.getElementById("save-steps");
    const steps = editor.value.split("\n").map(s => s.trim()).filter(Boolean);
    if (JSON.stringify(steps) === JSON.stringify(d.steps)) {
      button.textContent = "No changes to save";
      return;
    }
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const {data, error} = await db.from("recipes").update({steps, updated_at:new Date().toISOString()}).eq("id", d.id).select().single();
      if (error) throw error;
      const saved = normalise(data);
      const logError = await addLog(saved, "Updated", "Changed: preparation instructions");
      if (logError) alert("The recipe was saved, but the change log could not be updated: " + logError);
      await loadRecipes();
      selectedDrink = recipes.find(recipe => recipe.id === saved.id) || saved;
      render();
    } catch (error) {
      alert("Could not save recipe: " + (error.message || "Please try again."));
      button.disabled = false;
      button.textContent = "Save changes";
    }
  });
  document.getElementById("delete-current")?.addEventListener("click", () => deleteRecipe(d));
}
function editRecipe(d) {
  const current = d || {name:"", category:activeTab, image:"", steps:[], note:""};
  app.innerHTML = '<section class="editor"><button class="back" id="cancel-edit">← Cancel</button><h2>' + (d ? "Edit recipe" : "Add recipe") + '</h2>' +
    '<form id="recipe-form"><label>Drink name<input name="name" required value="' + esc(current.name) + '"></label>' +
    '<label>Category<select name="category"><option value="cocktails">Cocktails</option><option value="mocktails">Mocktails</option><option value="classics">Classic Cocktails</option></select></label>' +
    '<label>Image path<input name="image" value="' + esc(current.image) + '" placeholder="images/example.JPG"></label>' +
    '<label>Preparation steps <span class="hint">One step per line</span><textarea name="steps" rows="7">' + esc(current.steps.join("\n")) + '</textarea></label>' +
    '<label>Note<textarea name="note" rows="3">' + esc(current.note) + '</textarea></label>' +
    '<button class="action-button" type="submit">Save recipe</button></form></section>';
  const form = document.getElementById("recipe-form");
  form.elements.category.value = current.category;
  document.getElementById("cancel-edit").addEventListener("click", () => render());
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const values = new FormData(form);
    const payload = {name:values.get("name").trim(), category:values.get("category"), image:values.get("image").trim(), steps:String(values.get("steps")).split("\n").map(s=>s.trim()).filter(Boolean), note:String(values.get("note")).trim(), updated_at:new Date().toISOString()};
    const action = d ? "Updated" : "Added";
    const changedFields = d ? ["name", "category", "image", "steps", "note"].filter(key => JSON.stringify(d[key] ?? "") !== JSON.stringify(payload[key] ?? "")) : [];
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    submit.textContent = "Saving…";
    try {
      const result = d ? await db.from("recipes").update(payload).eq("id", d.id).select().single() : await db.from("recipes").insert(payload).select().single();
      if (result.error) throw result.error;
      const saved = normalise(result.data);
      const summary = d ? (changedFields.length ? "Changed: " + changedFields.join(", ") : "Saved without changing fields") : "New recipe created";
      const logError = await addLog(saved, action, summary);
      if (logError) alert("The recipe was saved, but the change log could not be updated: " + logError);
      await loadRecipes();
      selectedDrink = recipes.find(recipe => recipe.id === saved.id) || saved;
      render();
    } catch (error) {
      alert("Could not save recipe: " + (error.message || "Please try again."));
      submit.disabled = false;
      submit.textContent = "Save recipe";
    }
  });
}
async function addLog(d, action, summary) {
  const {error} = await db.from("change_log").insert({recipe_id:d.id, recipe_name:d.name, action, summary});
  if (error) {
    console.error("Change log error:", error.message);
    return error.message;
  }
  return null;
}
async function deleteRecipe(d) {
  if (!confirm('Delete "' + d.name + '"?')) return;
  const {error} = await db.from("recipes").delete().eq("id", d.id);
  if (error) return alert("Could not delete recipe: " + error.message);
  const {error:logError} = await db.from("change_log").insert({recipe_id:null, recipe_name:d.name, action:"Deleted", summary:"Recipe deleted"});
  if (logError) alert("The recipe was deleted, but the change log could not be updated: " + logError.message);
  selectedDrink = null; await loadRecipes();
}
async function renderLog() {
  app.innerHTML = '<section class="editor"><button class="back" id="back-from-log">← Back to recipes</button><h2>Change log</h2><p class="hint">Recent recipe changes</p><div id="log-list">Loading…</div></section>';
  document.getElementById("back-from-log").addEventListener("click", () => { showingLog = false; render(); });
  const {data, error} = await db.from("change_log").select("*").order("created_at", {ascending:false}).limit(100);
  const list = document.getElementById("log-list");
  if (error) { list.textContent = "Could not load change log: " + error.message; return; }
  list.innerHTML = data.length ? data.map(x => '<article class="log-entry"><strong>' + esc(x.recipe_name) + '</strong><span>' + esc(x.action) + ' — ' + esc(x.summary) + '</span><time>' + (Number.isNaN(Date.parse(x.created_at)) ? "" : new Date(x.created_at).toLocaleString()) + '</time></article>').join("") : '<p>No changes recorded yet.</p>';
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => {activeTab=b.dataset.tab; selectedDrink=null; showingLog=false; render();}));
document.getElementById("edit-toggle").addEventListener("click", () => {
  if (editingEnabled) { editingEnabled=false; selectedDrink=null; render(); document.getElementById("edit-toggle").textContent="Edit recipes"; return; }
  const pin = prompt("Enter the editing PIN");
  if (pin === null) return;
  if (pin !== EDIT_PIN) return alert("Incorrect PIN");
  editingEnabled=true; document.getElementById("edit-toggle").textContent="Finish editing"; render();
});
document.getElementById("log-toggle").addEventListener("click", () => {showingLog=!showingLog; selectedDrink=null; render();});
loadRecipes().catch(error => {
  console.error(error);
  app.innerHTML = '<section class="empty"><strong>Unable to load recipes</strong><p>' + esc(error.message) + '</p></section>';
});