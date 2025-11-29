# ... existing code ...
    def offer_add_action(self, offer):
        name, typ, tags, price, rating, location, desc = offer
        if price != 0 and self.profile["budget"] < price:
            messagebox.showinfo("Büdcə çatmır", "Kifayət qədər pulun yoxdur. Əlavə olunmadı.")
            return
        # burada əlavə etmə loqikası: məsələn, marşrut kimi saxla və büdcədən çıx
        if price != 0:
            # subtract and clamp to zero
            self.profile["budget"] = max(0, int(self.profile.get("budget", 0)) - int(price))
            self.lbl_budget.config(text=f"Büdcə: {self.profile['budget']} AZN")
        # marşrut kimi saxla
        new_route = {
            "id": random.randint(1000000, 9999999),
            "type": typ,
            "name": name,
            "price": price,
            "duration": None,
            "description": desc
        }
        self.routes.append(new_route)
        save_json_file(ROUTES_FILE, self.routes)
        # ensure profile persisted with updated budget and any changes
        save_json_file(PROFILE_FILE, self.profile)
        # provide immediate feedback to user
        messagebox.showinfo("Əlavə olundu", f"{name} marşrutlarınız siyahısına əlavə olundu.")
# ... existing code ...