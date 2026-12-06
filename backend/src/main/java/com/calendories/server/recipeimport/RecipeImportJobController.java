package com.calendories.server.recipeimport;

import com.calendories.server.recipe.Recipe;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/recipe-imports/jobs")
@RequiredArgsConstructor
public class RecipeImportJobController {

    private final RecipeImportJobs jobs;

    @PostMapping(consumes = "multipart/form-data")
    public ResponseEntity<RecipeImportView> submit(@RequestParam(name = "files", required = false) List<MultipartFile> files,
                                                   @RequestParam(name = "text", required = false) String text,
                                                   @RequestParam(name = "url", required = false) String url,
                                                   Authentication authentication) {
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(jobs.submit(files, text, url, authentication.getName()));
    }

    @GetMapping
    public RecipeImportsView list(Authentication authentication) {
        return jobs.list(authentication.getName());
    }

    @GetMapping("/{id}")
    public RecipeImportView get(@PathVariable UUID id, Authentication authentication) {
        return jobs.get(id, authentication.getName());
    }

    @PostMapping("/{id}/recipes/{index}")
    public Recipe save(@PathVariable UUID id, @PathVariable int index, @RequestBody Recipe recipe,
                       Authentication authentication) {
        return jobs.save(id, index, recipe, authentication.getName());
    }

    @DeleteMapping("/{id}/recipes/{index}")
    public ResponseEntity<Void> dismiss(@PathVariable UUID id, @PathVariable int index, Authentication authentication) {
        jobs.dismiss(id, index, authentication.getName());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/recipes/{index}/restore")
    public ResponseEntity<Void> restore(@PathVariable UUID id, @PathVariable int index, Authentication authentication) {
        jobs.restore(id, index, authentication.getName());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> dismiss(@PathVariable UUID id, Authentication authentication) {
        jobs.dismiss(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/restore")
    public ResponseEntity<Void> restore(@PathVariable UUID id, Authentication authentication) {
        jobs.restore(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}
